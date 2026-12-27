import type { SpaceProject, SpaceReady } from "@vmc/shared";
import { describe, expect, it } from "vitest";
import { cleanMessage, lastUsed, projectsFor, recommended } from "./space";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const project = (id: string, days: number | null, bytes: number, over: Partial<SpaceProject> = {}): SpaceProject => ({
  id, name: id, path: id, bytes: bytes * 2, parts: bytes ? [{ path: "node_modules", kind: "deps", bytes }] : [], branch: null, linked: false, changed: 0, unpushed: 0,
  lastUsedAt: days === null ? null : NOW - days * DAY, inUse: null, blockers: ["1 stash"], extras: [], extraCount: 0, state: "", ...over,
});

describe("cleanup list", () => {
  it("shows idle projects that free something, largest first", () => {
    const list = [project("small", 40, 1), project("large", 40, 9), project("recent", 2, 50), project("unknown", null, 5), project("nothing", 40, 0), project("removable", 40, 0, { blockers: [], bytes: 4 })];
    expect(projectsFor(list, 30, NOW).map((p) => p.id)).toEqual(["large", "removable", "small"]);
    expect(projectsFor(list, 0, NOW)).toHaveLength(5);
  });

  it("suggests only what can be cleared now, and never a store projects share", () => {
    const cache = (id: string, routine: boolean, blocked: string | null = null) => ({ id, label: id, path: id, bytes: 1, routine, blocked });
    const scan = { caches: [cache("npm", true), cache("pnpm", false), cache("bun", true, "In use")] } as SpaceReady;
    const shown = [project("a", 40, 1), project("busy", 40, 1, { inUse: "node" }), project("gone", 40, 0)];
    const notes = Object.fromEntries(["cache:npm", "cache:pnpm", "cache:bun", "project:a", "project:busy", "project:gone"].map((key) => [key, { advice: "clear" as const, text: "" }]));
    expect(recommended(scan, shown, notes)).toEqual(["cache:npm", "project:a"]);
    expect(recommended(scan, shown, {})).toEqual([]);
  });

  it("says what was freed and what was skipped", () => {
    const row = (id: string, state: "cleaned" | "skipped", reason: string | null) => ({ kind: "parts", id, state, reason, freedBytes: state === "cleaned" ? 1024 ** 3 : 0 });
    const done = (results: ReturnType<typeof row>[]) => cleanMessage({ status: "done", freeBytes: 2 * 1024 ** 3, results }, (_kind, id) => id);
    expect(done([row("a", "cleaned", null)])).toEqual({ state: "success", message: "Cleared 1.0 GB. 2.0 GB free now." });
    expect(done([row("a", "cleaned", null), row("b", "skipped", "In use by node")])).toEqual({ state: "warning", message: "Cleared 1.0 GB. 2.0 GB free now. b: in use by node." });
    expect(done([row("b", "skipped", "In use")]).message).toBe("Nothing was deleted. b: in use.");
  });

  it("writes ages in plain words", () => {
    expect([0, 1, 12, 100, 800].map((d) => lastUsed(NOW - d * DAY, NOW))).toEqual(["Used today", "Used yesterday", "Used 12 days ago", "Used 3 months ago", "Used 2 years ago"]);
  });
});
