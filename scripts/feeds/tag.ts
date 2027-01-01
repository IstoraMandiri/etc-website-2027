import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ContentIndex } from "../../src/graph/index-scan";
import { englishLineIssues } from "../agent/job";
import { catalogue, isTaggable } from "../agent/names";
import { type Llm, parseJsonReply } from "../lib/llm";
import type { FeedItem } from "./item";

export interface Tagged {
  about?: string[];
  summary?: string;
  drop?: string;
}

const maxAbout = 3;

export async function tagItems(
  items: readonly FeedItem[],
  llm: Llm,
  index: ContentIndex,
  repo: string,
  log: (line: string) => void,
): Promise<Map<FeedItem, Tagged>> {
  const out = new Map<FeedItem, Tagged>();
  if (!items.length) return out;
  const brief = await readFile(join(repo, "agents/tag-news.md"), "utf8").catch(() => "");
  const system = [
    "You tag new feed items for ethereumclassic.org. The tag-news brief follows, then the entity catalogue.",
    "Answer with JSON only.",
    "",
    brief,
    "",
    "## Entity Catalogue (id, type, title, aliases)",
    "",
    catalogue(index),
  ].join("\n");
  const size = 10;
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size);
    const prompt = [
      "Tag these new items. Reply with a JSON array, one object per item, in the same order:",
      '{"n": <number>, "about": ["<entity id>", ...], "summary": "<one line>"}',
      'or, for an item that is not about Ethereum Classic, or is spam or shilling, {"n": <number>, "drop": "<reason>"}.',
      "",
      JSON.stringify(
        batch.map((item, n) => ({
          n,
          title: item.title,
          url: item.url,
          date: item.date,
          publisher: item.publisher ?? item.channel,
        })),
        null,
        2,
      ),
    ].join("\n");
    let replies: unknown;
    try {
      replies = parseJsonReply(await llm.complete({ system, prompt }));
    } catch (error) {
      log(`feeds: tagging batch ${i / size + 1} failed, ${(error as Error).message}`);
      continue;
    }
    for (const reply of Array.isArray(replies) ? replies : []) {
      const r = reply as { n?: unknown; about?: unknown; summary?: unknown; drop?: unknown };
      const item = typeof r.n === "number" ? batch[r.n] : undefined;
      if (!item) continue;
      if (typeof r.drop === "string" && r.drop.trim()) {
        out.set(item, { drop: r.drop.trim() });
        continue;
      }
      const about = (Array.isArray(r.about) ? r.about : [])
        .filter((id): id is string => typeof id === "string" && isTaggable(index, id))
        .slice(0, maxAbout);
      const summary =
        typeof r.summary === "string" &&
        r.summary.trim() &&
        englishLineIssues(r.summary.trim()).length === 0 &&
        r.summary.trim().toLowerCase() !== item.title.toLowerCase()
          ? r.summary.trim()
          : undefined;
      out.set(item, { about: [...new Set([...item.about, ...about])], summary });
    }
  }
  return out;
}
