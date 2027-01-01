import { existsSync } from "node:fs";
import { join } from "node:path";
import { trafficDay } from "../../src/traffic/day";
import type { ExportDoc } from "../../src/traffic/export";
import { type BatchContext, repoPath, writeIfChanged } from "./context";

export const defaultExportUrl = "https://etc-neoclassic.netlify.app/export";

export async function runTraffic(ctx: BatchContext): Promise<string> {
  const secret = ctx.env.NEOCLASSIC_EXPORT_SECRET;
  if (!secret) return "traffic: skipped, NEOCLASSIC_EXPORT_SECRET is not set";
  const day = new Date(ctx.now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const path = join(ctx.content, "data", "traffic", `${day}.json`);
  if (existsSync(path)) return `traffic: ${day} already recorded`;
  const base = ctx.env.NEOCLASSIC_EXPORT_URL ?? defaultExportUrl;
  const doc = await ctx.http.json<ExportDoc>(`${base}?date=${day}`, {
    headers: { authorization: `Bearer ${secret}` },
  });
  if (doc.pageViews === undefined && doc.topMissing.length === 0) {
    ctx.report.failed.push(`traffic: the export had nothing for ${day} (${doc.errors.join("; ")})`);
    return `traffic: nothing recorded for ${day}`;
  }
  const data = trafficDay(day, doc);
  await writeIfChanged(path, `${JSON.stringify(data, null, 2)}\n`);
  return `traffic: ${day} recorded in ${repoPath(ctx, path)}, analytics ${doc.analytics}`;
}
