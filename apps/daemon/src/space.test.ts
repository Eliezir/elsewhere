import type { SpaceCleanInput, SpaceCleanResult, SpaceReady, SpaceScan } from "@vmc/shared";
import { expect, it, vi } from "vitest";
import { createLights } from "./lights";
import { createSpace } from "./space";

const DAY = 86_400_000;
const NOW = 100 * DAY;
const GB = 1024 ** 3;
const project = (id: string, idleDays: number, inUse: string | null = null, bytes = GB) => ({
  id, name: `${id}-name`, path: `~/${id}`, bytes: null, parts: [{ path: "node_modules", kind: "deps" as const, bytes }, { path: "app/.next", kind: "build" as const, bytes }], branch: "main", linked: false, changed: 0, unpushed: 0,
  lastUsedAt: NOW - idleDays * DAY, inUse, blockers: [], extras: [".env"], extraCount: 1, state: "s",
});
const SCAN: SpaceReady = {
  status: "ready", at: NOW, complete: true, disk: { freeBytes: 5 * GB, totalBytes: 100 * GB }, others: [],
  caches: [{ id: "npm", label: "npm downloads", path: "~/.npm", bytes: 4 * GB, routine: true, blocked: null }, { id: "pnpm", label: "pnpm store", path: "~/s", bytes: 9 * GB, routine: false, blocked: null }, { id: "pip", label: "pip downloads", path: "~/p", bytes: 5, routine: true, blocked: null }],
  projects: [project("old", 60), project("fresh", 2), project("busy", 60, "node")],
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const make = (clean = vi.fn(async (input: SpaceCleanInput): Promise<SpaceCleanResult> => ({
  status: "done", freeBytes: 9 * GB, results: input.items.map((item) => (item.id === "fresh" ? { kind: item.kind, id: item.id, state: "skipped" as const, reason: "In use by vite", freedBytes: 0 } : { kind: item.kind, id: item.id, state: "cleaned" as const, reason: null, freedBytes: 2 * GB })),
})), scan = async (): Promise<SpaceScan> => SCAN) => ({ clean, space: createSpace({ scan, clean, now: () => NOW }) });

it("offers only caches and rebuildable project files, and suggests the ones that cost little", async () => {
  const { space } = make();
  expect(space.scan()).toMatchObject({ state: "scanning", since: NOW });
  await settle();
  const { state, scan } = space.read();
  expect(state).toBe("idle");
  expect(scan?.items.map((item) => [item.id, item.suggested, item.blocked])).toEqual([
    ["cache:pnpm", false, null], ["cache:npm", true, null], ["project:old", true, null], ["project:fresh", false, null], ["project:busy", false, "In use by node"],
  ]);
  // Neither paths nor the names of private files.
  expect(JSON.stringify(space.read())).not.toMatch(/~|\.env|node_modules/);
});

it("tells apart two copies of a project by the folder they're in", async () => {
  const copies = [{ ...project("a", 40), name: "atlas", path: "~/atlas" }, { ...project("b", 40), name: "atlas", path: "~/old/atlas" }];
  const { space } = make(undefined, async () => ({ ...SCAN, caches: [], projects: copies }));
  space.scan();
  await settle();
  expect(space.read().scan?.items.map((item) => item.name)).toEqual(["~/atlas", "old/atlas"]);
});

it("clears what was chosen from the scan on screen, and says what was skipped", async () => {
  const { space, clean } = make();
  expect(space.clean({ at: NOW, ids: ["cache:npm"] })).toBeNull();
  space.scan();
  expect(space.clean({ at: NOW, ids: ["cache:npm"] })).toBeNull();
  await settle();
  for (const wrong of [{ at: NOW - 1, ids: ["cache:npm"] }, { at: NOW, ids: ["cache:npm", "project:../x"] }, { at: NOW, ids: ["cache:pip"] }]) expect(space.clean(wrong)).toBeNull();
  expect(clean).not.toHaveBeenCalled();
  expect(space.clean({ at: NOW, ids: ["cache:npm", "project:old", "project:fresh", "project:old"] })).toMatchObject({ state: "cleaning" });
  expect(space.scan().state).toBe("cleaning");
  await settle();
  expect(clean).toHaveBeenCalledExactlyOnceWith({ target: null, items: [{ kind: "cache", id: "npm" }, { kind: "parts", id: "old", parts: ["node_modules", "app/.next"], minIdleDays: 30 }, { kind: "parts", id: "fresh", parts: ["node_modules", "app/.next"] }] });
  const { scan, result } = space.read();
  expect(result).toEqual({ at: NOW, freedBytes: 4 * GB, cleaned: 2, skipped: [{ name: "fresh-name", reason: "In use by vite" }] });
  expect(scan?.freeBytes).toBe(9 * GB);
  expect(scan?.items.map((item) => item.id)).toEqual(["cache:pnpm", "project:fresh", "project:busy"]);
  expect(space.clean({ at: NOW, ids: ["cache:npm"] })).toBeNull();
});

it("says why a scan or a cleanup didn't finish, and can try again", async () => {
  const failing = make(vi.fn(async () => { throw new Error("private detail"); }), async () => ({ status: "unavailable", reason: "Cleanup needs Python 3 on this computer." }));
  failing.space.scan();
  await settle();
  expect(failing.space.read()).toMatchObject({ state: "idle", problem: "Cleanup needs Python 3 on this computer.", scan: null });
  const { space } = make(vi.fn(async () => { throw new Error("private detail"); }));
  space.scan();
  await settle();
  space.clean({ at: NOW, ids: ["cache:npm"] });
  await settle();
  expect(space.read()).toMatchObject({ state: "idle", problem: "Something went wrong on the PC. Scan again." });
  expect(space.scan().state).toBe("scanning");
});

it("tells apart why the lights can't be switched", async () => {
  const reply = (code: string, body = "") => createLights(async () => `${body}\r\n@@LIGHTS ${code}\r\n`);
  const body = (setUp: boolean, work: boolean, last: string | null = "off") => JSON.stringify({ setUp, work, last });
  expect(await reply("200", body(true, true))("off")).toEqual({ state: "ready", last: "off" });
  expect(await reply("200", body(true, false))()).toEqual({ state: "held", last: "off" });
  expect(await reply("409", body(true, true, null))("restore")).toEqual({ state: "failed", last: null });
  expect(await reply("409", body(false, true))("off")).toMatchObject({ state: "not-set-up" });
  expect(await reply("000")()).toEqual({ state: "closed", last: null });
  expect(await reply("403", "{}")()).toEqual({ state: "closed", last: null });
  expect(await reply("none")()).toEqual({ state: "none", last: null });
  expect(await createLights(async () => "")()).toEqual({ state: "failed", last: null });
});
