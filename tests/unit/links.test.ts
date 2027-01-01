import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { applyTransitions, foldResults } from "../../scripts/links/check";
import type { Records } from "../../scripts/links/lib/records";
import { emptyState } from "../../scripts/links/lib/state";
import { syncRecords } from "../../scripts/links/scan";
import {
  type ArchiveRecord,
  archiveFile,
  archiveId,
  type LoadedRecord,
  readArchive,
} from "../../src/links/archive";
import { workDir } from "./helpers";

const slock = "https://blog.slock.it/hard-fork-specification-24b889e70703";

function recordsOf(...list: Partial<ArchiveRecord>[]): Records {
  const map: Records = new Map();
  for (const r of list) {
    const record = { status: "unknown", origin: "auto", ...r } as LoadedRecord;
    record.file = `data/archive/${archiveId(record.url).slice(0, 2)}/${archiveId(record.url)}.yaml`;
    map.set(record.url, record);
  }
  return map;
}

describe("scan", () => {
  test("creates records, moves citedAt earlier and leaves manual records alone", async () => {
    const root = await workDir("links-scan-");
    const manual = "https://manual.example.net/";
    await mkdir(join(root, "data/archive"), { recursive: true });
    await writeFile(
      join(root, "data/archive/abcdef01.yaml"),
      `url: ${manual}\ncitedAt: 2020-01-01\nstatus: dead\norigin: manual\n`,
    );
    await writeFile(
      join(root, "data/archive/abcdef02.yaml"),
      `url: ${slock}\ncitedAt: 2018-01-01\nstatus: alive\norigin: auto\n`,
    );
    const records = await readArchive(root);
    const found = new Map([
      ["https://new.example.net/", { date: "2021-05-05", pages: new Set(["/a/"]) }],
      [slock, { date: "2016-07-15", pages: new Set(["/b/"]) }],
      [manual, { date: "2010-01-01", pages: new Set(["/c/"]) }],
    ]);
    const result = await syncRecords(
      root,
      records,
      found,
      new Map([["https://new.example.net/", "2020-02-02"]]),
    );
    expect(result).toEqual({ found: 3, created: 1, redated: 1 });
    const fresh = parse(await readFile(archiveFile(root, "https://new.example.net/"), "utf8"));
    expect(fresh).toEqual({
      url: "https://new.example.net/",
      citedAt: "2020-02-02",
      status: "unknown",
      origin: "auto",
    });
    expect(await readFile(join(root, "data/archive/abcdef02.yaml"), "utf8")).toContain(
      "citedAt: 2016-07-15",
    );
    expect(await readFile(join(root, "data/archive/abcdef01.yaml"), "utf8")).toContain(
      "citedAt: 2020-01-01",
    );
  });
});

describe("daily check", () => {
  test("three failing days make a link dead, a wall makes it blocked, a success clears the count", async () => {
    const root = await workDir("links-check-");
    const records = recordsOf(
      { url: "https://dies.example.net/", status: "alive" },
      { url: "https://wall.example.net/", status: "unknown" },
      { url: "https://back.example.net/", status: "dead", since: "2026-01-01" },
      { url: "https://rot.example.net/", status: "rotted" },
      { url: "https://pin.example.net/", status: "alive", origin: "manual" },
    );
    const state = emptyState();
    const day = (
      d: string,
      results: [
        string,
        Parameters<typeof foldResults>[2] extends Map<string, infer R> ? R : never,
      ][],
    ) => foldResults(records, state, new Map(results), d);
    const fail = { kind: "dead" as const, code: 404 };
    const wall = { kind: "blocked" as const, code: 403 };
    expect(
      day("2026-10-25", [
        ["https://dies.example.net/", fail],
        ["https://wall.example.net/", wall],
        ["https://back.example.net/", { kind: "ok" }],
        ["https://rot.example.net/", { kind: "ok" }],
        ["https://pin.example.net/", fail],
      ]),
    ).toEqual([{ url: "https://back.example.net/", from: "dead", to: "alive" }]);
    expect(day("2026-10-25", [["https://dies.example.net/", fail]])).toEqual([]);
    expect(
      day("2026-10-26", [
        ["https://dies.example.net/", fail],
        ["https://wall.example.net/", wall],
      ]),
    ).toEqual([]);
    const third = day("2026-10-27", [
      ["https://dies.example.net/", fail],
      ["https://wall.example.net/", wall],
      ["https://pin.example.net/", fail],
    ]);
    expect(third).toEqual([
      { url: "https://dies.example.net/", from: "alive", to: "dead" },
      { url: "https://wall.example.net/", from: "unknown", to: "blocked" },
    ]);
    expect(await applyTransitions(root, records, third, "2026-10-27")).toBe(2);
    expect(
      parse(await readFile(archiveFile(root, "https://dies.example.net/"), "utf8")),
    ).toMatchObject({ status: "dead", since: "2026-10-27" });
    day("2026-10-28", [["https://wall.example.net/", { kind: "ok" }]]);
    expect(state.checks["https://wall.example.net/"]).toEqual({
      failDays: [],
      lastOk: "2026-10-28",
    });
  });
});
