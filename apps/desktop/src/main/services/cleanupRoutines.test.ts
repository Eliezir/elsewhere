import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpaceCleanInput, SpaceProject, SpaceReady, SpaceScan } from "@vmc/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCleanupRoutines } from "./cleanupRoutines";

const DAY = 86_400_000;
const START = 1_800_000_000_000;
let dir = "";
let now = START;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "routines-")); now = START; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const project = (name: string, days: number, over: Partial<SpaceProject> = {}): SpaceProject => ({
  id: name, name, path: `~/${name}`, bytes: 10, parts: [{ path: "node_modules", kind: "deps", bytes: 5 }], branch: null, linked: false, changed: 0, unpushed: 0,
  lastUsedAt: START - days * DAY, inUse: null, blockers: [], extras: [], extraCount: 0, state: "s", ...over,
});
const cache = (id: string, routine: boolean, blocked: string | null = null) => ({ id, label: id, path: id, bytes: 5, routine, blocked });
const ready: SpaceReady = {
  status: "ready", at: START, complete: true, disk: { freeBytes: 1, totalBytes: 2 }, others: [],
  caches: [cache("npm", true), cache("pnpm", false), cache("bun", true, "In use")],
  projects: [project("old", 100), project("recent", 5), project("running", 100, { inUse: "node" })],
};

function setup(scan: SpaceScan = ready) {
  const scanned = vi.fn(async () => scan);
  const clean = vi.fn(async (input: SpaceCleanInput) => ({ status: "done" as const, freeBytes: 1, results: input.items.map((i) => ({ kind: i.kind, id: i.id, state: "cleaned" as const, reason: null, freedBytes: 1024 ** 3 })) }));
  const notify = vi.fn();
  const routines = createCleanupRoutines({ file: () => join(dir, "r.json"), now: () => now, scan: scanned, clean, notify, computers: () => [{ target: null, name: "this Mac" }] });
  return { routines, scanned, clean, notify };
}

describe("cleanup routines", () => {
  it("does nothing until one is turned on, or when the file is damaged", async () => {
    writeFileSync(join(dir, "r.json"), '{"local":{"caches":{"every":"hourly"},"parts":5}}');
    const { routines, scanned } = setup();
    await routines.tick();
    expect(scanned).not.toHaveBeenCalled();
    expect((await routines.read(null)).caches.every).toBe("off");
  });

  it("waits a full period, then clears only caches meant for routines", async () => {
    const { routines, clean, notify } = setup();
    await routines.set({ target: null, kind: "caches", every: "week", idleDays: 60 });
    now += 6 * DAY;
    await routines.tick();
    expect(clean).not.toHaveBeenCalled();
    now += DAY;
    await routines.tick();
    await routines.tick();
    expect(clean).toHaveBeenCalledTimes(1);
    expect(clean.mock.calls[0]?.[0].items).toEqual([{ kind: "cache", id: "npm" }]);
    expect(notify).toHaveBeenCalledWith("Cleanup on this Mac", "Package caches: Cleared 1.0 GB.");
    expect((await routines.read(null)).caches).toMatchObject({ since: now, last: { at: now, text: "Cleared 1.0 GB." } });
  });

  it("clears only idle projects and has the engine check the idle time again", async () => {
    const { routines, clean } = setup();
    await routines.set({ target: null, kind: "parts", every: "month", idleDays: 60 });
    now += 30 * DAY;
    await routines.tick();
    expect(clean.mock.calls[0]?.[0].items).toEqual([{ kind: "parts", id: "old", parts: ["node_modules"], minIdleDays: 60 }]);
  });

  it("only reminds about whole projects", async () => {
    const { routines, clean, notify } = setup();
    await routines.set({ target: null, kind: "projects", every: "week", idleDays: 60 });
    now += 7 * DAY;
    await routines.tick();
    expect(clean).not.toHaveBeenCalled();
    expect(notify.mock.calls[0]?.[1]).toContain("2 old projects");
  });

  it("tries again later when the computer is asleep, and stops when turned off", async () => {
    const { routines, scanned, clean } = setup({ status: "unavailable", reason: "asleep" });
    await routines.set({ target: null, kind: "caches", every: "week", idleDays: 60 });
    now += 8 * DAY;
    await routines.tick();
    await routines.tick();
    expect(scanned).toHaveBeenCalledTimes(1);
    now += 7 * 60 * 60_000;
    await routines.tick();
    expect(scanned).toHaveBeenCalledTimes(2);
    await routines.set({ target: null, kind: "caches", every: "off", idleDays: 60 });
    now += 60 * DAY;
    await routines.tick();
    expect(scanned).toHaveBeenCalledTimes(2);
    expect(clean).not.toHaveBeenCalled();
  });
});
