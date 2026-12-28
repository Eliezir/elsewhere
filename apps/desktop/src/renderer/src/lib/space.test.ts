import type { SpaceProject, SpaceReady } from "@vmc/shared";
import { describe, expect, it } from "vitest";
import { cleanMessage, lastUsed, chosenFrom, dependenciesFor, projectsFor, suggestions } from "./space";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const project = (id: string, days: number | null, bytes: number, over: Partial<SpaceProject> = {}): SpaceProject => ({
  id, name: id, path: id, bytes: bytes * 2, parts: bytes ? [{ path: "node_modules", kind: "deps", bytes }] : [], branch: null, linked: false, changed: 0, unpushed: 0,
  lastUsedAt: days === null ? null : NOW - days * DAY, inUse: null, blockers: ["1 stash"], extras: [], extraCount: 0, state: "", ...over,
});

describe("cleanup list", () => {
  it("shows idle projects, the ones that can be deleted first, then by size", () => {
    const list = [project("small", 40, 1), project("large", 40, 9), project("recent", 2, 50), project("unknown", null, 5), project("nothing", 40, 0), project("removable", 40, 0, { blockers: [], bytes: 4 })];
    expect(projectsFor(list, 30, NOW).map((p) => p.id)).toEqual(["removable", "large", "small", "nothing"]);
    expect(projectsFor(list, 0, NOW)).toHaveLength(6);
    expect(dependenciesFor(list, 30, NOW).map((p) => p.id)).toEqual(["large", "small"]);
  });

  const cache = (id: string, routine: boolean, blocked: string | null = null) => ({ id, label: id, path: id, bytes: 1, routine, blocked });
  const scan = {
    caches: [cache("npm", true), cache("pnpm", false), cache("bun", true, "In use")],
    projects: [project("work", 40, 1), project("busy", 40, 1, { inUse: "node", blockers: ["In use"] }), project("done", 40, 3, { blockers: [], state: "s" }), project("new", 2, 1, { blockers: [] })],
  } as unknown as SpaceReady;

  it("suggests only what can be cleared now, and never a store projects share", () => {
    const notes = Object.fromEntries(["cache:npm", "cache:pnpm", "cache:bun", "project:work", "project:busy", "project:done"].map((key) => [key, { advice: key === "project:done" ? "remove" as const : "clear" as const, text: "" }]));
    expect(suggestions(scan, notes, 30, NOW)).toEqual({ caches: ["cache:npm"], parts: ["parts:done", "parts:work"], projects: ["project:done"], claude: ["cache:npm", "parts:work", "project:done"] });
    expect(suggestions(scan, {}, 30, NOW).claude).toEqual([]);
    // Advice can't unlock a project that holds work.
    expect(suggestions(scan, { "project:work": { advice: "remove", text: "" } }, 30, NOW).claude).toEqual(["parts:work"]);
  });

  it("sends each project once, and drops anything that can't be deleted", () => {
    const chosen = chosenFrom(scan, new Set(["cache:npm", "cache:bun", "parts:done", "project:done", "parts:work", "project:work", "parts:busy", "project:gone"]));
    expect(chosen.items).toEqual([{ kind: "cache", id: "npm" }, { kind: "parts", id: "work", parts: ["node_modules"] }, { kind: "project", id: "done", name: "done", state: "s" }]);
    expect(chosen).toMatchObject({ count: 3, bytes: 1 + 1 + 6 });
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
