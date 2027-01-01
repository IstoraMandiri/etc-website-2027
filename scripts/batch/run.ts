import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { formatIssue } from "../../src/graph/index-scan";
import { validateContent } from "../../src/graph/validate";
import { runFeeds } from "../feeds/run";
import { runArchive } from "./archive";
import { runCalls } from "./calls/index";
import { type BatchContext, type BatchReport, newReport, scanner } from "./context";
import { batchBaseTrailer, batchSubject, runCredits } from "./credits";
import { changedPaths, commitPaths, git } from "./git";
import { Http, type HttpOptions } from "./http";
import { runMetrics } from "./metrics";
import { isBotPath, managedEventPrefix } from "./paths";
import { runReleases } from "./releases";
import { runTraffic } from "./traffic";

export const stepNames = [
  "calls",
  "feeds",
  "releases",
  "metrics",
  "traffic",
  "archive",
  "credits",
] as const;
export type StepName = (typeof stepNames)[number];

export interface BatchOptions {
  repo: string;
  content?: string;
  now?: Date;
  steps?: readonly StepName[];
  commit?: boolean;
  allowDirty?: boolean;
  http?: HttpOptions;
  env?: Record<string, string | undefined>;
  callsClone?: string;
  feeds?: string[];
  network?: boolean;
  log?: (line: string) => void;
  overrides?: Partial<Record<StepName, (ctx: BatchContext) => Promise<string>>>;
}

export interface BatchResult {
  report: BatchReport;
  changed: string[];
  commit?: string;
  message: string;
}

const managedMark = /^managed:\s*cc\s*$/m;

/**
 * A folder in HEAD counts only when HEAD marks it managed, so the batch's own write never vouches
 * for a folder a person made.
 */
async function isManaged(repo: string, folder: string): Promise<boolean> {
  const dir = `${managedEventPrefix}${folder}/`;
  const inHead = (await git(repo, ["ls-tree", "--name-only", "HEAD", "--", dir])).trim() !== "";
  if (inHead) {
    const before = await git(repo, ["show", `HEAD:${dir}index.md`]).catch(() => undefined);
    return before !== undefined && managedMark.test(before);
  }
  const now = await readFile(join(repo, `${dir}index.md`), "utf8").catch(() => undefined);
  return now !== undefined && managedMark.test(now);
}

export function commitMessage(report: BatchReport, changed: number, base?: string): string {
  const subject = `${batchSubject} ${changed} file${changed === 1 ? "" : "s"} from the hourly run`;
  const body = [
    ...report.lines,
    ...(report.held.length ? ["", "Held for a person:", ...report.held.map((h) => `- ${h}`)] : []),
    ...(report.failed.length
      ? ["", "Failed this run:", ...report.failed.map((f) => `- ${f}`)]
      : []),
  ];
  // A merge can land while the run is out, between this commit and the batch commit after the
  // rebase, so credits read from here.
  const trailer = base ? `\n${batchBaseTrailer} ${base}\n` : "";
  return `${subject}\n\n${body.join("\n")}\n${trailer}`;
}

export async function runBatch(options: BatchOptions): Promise<BatchResult> {
  const repo = resolve(options.repo);
  const content = resolve(options.content ?? join(repo, "content"));
  const log = options.log ?? ((line: string) => console.log(line));
  const env = options.env ?? process.env;
  const cacheDir = join(repo, ".cache", "batch");
  const before = await changedPaths(repo);
  const base = (await git(repo, ["rev-parse", "HEAD"]).catch(() => "")).trim() || undefined;
  if (options.commit && before.length && !options.allowDirty) {
    throw new Error(
      `content/ has uncommitted changes, the batch commits only its own work:\n${before.slice(0, 10).join("\n")}`,
    );
  }
  const ctx: BatchContext = {
    repo,
    content,
    now: options.now ?? new Date(),
    http: new Http({
      cacheDir: join(cacheDir, "http"),
      githubToken: env.GITHUB_TOKEN,
      ...options.http,
    }),
    cacheDir,
    report: newReport(),
    log,
    env,
    scan: scanner(content),
  };
  const steps: Record<StepName, (ctx: BatchContext) => Promise<string>> = {
    calls: (c) => runCalls(c, { clone: options.callsClone }),
    feeds: (c) => runFeeds(c, { only: options.feeds }),
    releases: (c) => runReleases(c),
    metrics: (c) => runMetrics(c),
    traffic: (c) => runTraffic(c),
    archive: (c) => runArchive(c),
    credits: (c) => runCredits(c, { network: options.network }),
    ...options.overrides,
  };
  for (const name of options.steps ?? stepNames) {
    const started = Date.now();
    try {
      const line = await steps[name](ctx);
      ctx.report.lines.push(line);
      log(`${line} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    } catch (error) {
      const message = `${name}: ${(error as Error).message}`;
      ctx.report.failed.push(message);
      log(`${message} (failed)`);
    }
  }
  for (const line of ctx.report.held) log(`held: ${line}`);
  log(`http: ${ctx.http.requests()} requests`);

  const changed = (await changedPaths(repo)).filter((p) => !before.includes(p));
  const message = commitMessage(ctx.report, changed.length, base);
  if (!changed.length) return { report: ctx.report, changed, message };

  const outside: string[] = [];
  for (const path of changed) {
    const folder = path.startsWith(managedEventPrefix)
      ? path.slice(managedEventPrefix.length).split("/")[0]
      : undefined;
    const managed = folder ? await isManaged(repo, folder) : false;
    if (!isBotPath(path, () => managed)) outside.push(path);
  }
  if (outside.length) {
    throw new Error(
      `the batch changed paths outside its own, nothing committed:\n${outside.join("\n")}`,
    );
  }
  const validation = await validateContent(content);
  if (validation.errors.length) {
    throw new Error(
      `the batch output fails validation, nothing committed:\n${validation.errors.slice(0, 20).map(formatIssue).join("\n")}`,
    );
  }
  if (!options.commit) return { report: ctx.report, changed, message };
  const sha = await commitPaths(repo, changed, message);
  log(`committed ${sha.slice(0, 12)}, ${changed.length} files`);
  return { report: ctx.report, changed, commit: sha, message };
}
