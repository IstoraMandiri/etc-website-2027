import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", ["-C", cwd, ...args], { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

export async function changedPaths(cwd: string, under = "content"): Promise<string[]> {
  const out = await git(cwd, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--",
    under,
  ]);
  const paths: string[] = [];
  const parts = out.split("\0").filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i] as string;
    const status = entry.slice(0, 2);
    paths.push(entry.slice(3));
    if (status.startsWith("R") || status.startsWith("C")) i++;
  }
  return [...new Set(paths)].sort();
}

export async function commitPaths(cwd: string, paths: string[], message: string): Promise<string> {
  await git(cwd, ["add", "--all", "--", ...paths]);
  await git(cwd, ["commit", "--quiet", "-m", message, "--", ...paths]);
  return (await git(cwd, ["rev-parse", "HEAD"])).trim();
}
