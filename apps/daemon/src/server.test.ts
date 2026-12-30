import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { recentAgents } from "./agents";
import { createScanner, type Pc } from "./pc";
import { createPhoneServer } from "./server";

const token = "t".repeat(43);
const SPACE = { state: "idle" as const, since: null, problem: null, scan: null, result: null };
const pc = {
  status: vi.fn(async () => ({ version: 1 as const, name: "pc", health: null, agents: [], asks: [], scanning: false, projects: null, sleep: null, idle: { state: "off" as const, action: null, idleMinutes: null, secondsLeft: null }, phone: null, can: [] })),
  power: vi.fn(async () => ({ ok: true, busy: false, reason: null, error: null })),
  cancel: vi.fn(async () => ({ cancelled: true })),
  stayOn: vi.fn(async () => ({ state: "off" as const, action: null, idleMinutes: null, secondsLeft: null })),
  whenIdle: vi.fn<Pc["whenIdle"]>(async ({ action, idleMinutes }) => ({ state: "watching", action, idleMinutes, secondsLeft: null })),
  lights: vi.fn<Pc["lights"]>(async (action) => ({ state: "ready", last: action ?? null })),
  space: { read: vi.fn(() => SPACE), scan: vi.fn(() => SPACE), clean: vi.fn<Pc["space"]["clean"]>(({ at }) => (at === 1 ? SPACE : null)) },
} satisfies Pc;
const server = createPhoneServer(token, pc);
let base = "";
const call = (path: string, init: RequestInit = {}, auth = `Bearer ${token}`) => fetch(base + path, { ...init, headers: { authorization: auth } });

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

it("does nothing without the exact secret", async () => {
  for (const auth of ["", "Bearer ", `Bearer ${token}x`, token]) {
    expect((await call("/v1/power", { method: "POST", body: '{"action":"shutdown"}' }, auth)).status).toBe(401);
    expect((await call("/v1/status", {}, auth)).status).toBe(401);
  }
  expect(pc.power).not.toHaveBeenCalled();
  expect(pc.status).not.toHaveBeenCalled();
  expect(() => createPhoneServer("", pc)).toThrow();
});

it("accepts only the known requests", async () => {
  expect((await (await call("/v1/status")).json())).toMatchObject({ name: "pc" });
  for (const body of ['{"action":"format"}', "nonsense", "", JSON.stringify({ action: "sleep", pad: "x".repeat(2000) })]) expect((await call("/v1/power", { method: "POST", body })).status).toBe(400);
  expect((await call("/v1/power")).status).toBe(404);
  expect(pc.power).not.toHaveBeenCalled();
  expect(await (await call("/v1/power", { method: "POST", body: '{"action":"sleep"}' })).json()).toMatchObject({ ok: true });
  expect(pc.power).toHaveBeenCalledWith("sleep", false);
  expect((await call("/v1/power/cancel")).status).toBe(404);
  expect(pc.cancel).not.toHaveBeenCalled();
  expect(await (await call("/v1/power/cancel", { method: "POST" })).json()).toEqual({ cancelled: true });
  expect((await call("/v1/stay-on", { method: "POST" })).status).toBe(200);
});

it("switches the lights, sets the idle action and clears space, with nothing else let through", async () => {
  const post = async (path: string, body?: unknown) => {
    const answer = await call(path, { method: "POST", ...(body !== undefined && { body: JSON.stringify(body) }) });
    return { code: answer.status, body: (await answer.json()) as unknown };
  };
  expect(await (await call("/v1/lights")).json()).toEqual({ state: "ready", last: null });
  expect(await post("/v1/lights", { action: "off" })).toEqual({ code: 200, body: { state: "ready", last: "off" } });
  expect(await post("/v1/idle", { action: "sleep", idleMinutes: 30 })).toMatchObject({ code: 200, body: { state: "watching", idleMinutes: 30 } });
  expect((await post("/v1/idle", { action: "shutdown", idleMinutes: 10, once: true })).code).toBe(200);
  expect(pc.whenIdle).toHaveBeenLastCalledWith({ action: "shutdown", idleMinutes: 10, once: true });
  expect((await call("/v1/space")).status).toBe(200);
  expect((await post("/v1/space/scan")).code).toBe(200);
  expect((await post("/v1/space/clean", { at: 1, ids: ["cache:npm", "x".repeat(5_000)] })).code).toBe(200);
  expect((await post("/v1/space/clean", { at: 2, ids: ["cache:npm"] })).code).toBe(409);
  pc.whenIdle.mockClear(); pc.lights.mockClear(); pc.space.clean.mockClear();
  for (const [path, body] of [["/v1/lights", { action: "purple" }], ["/v1/lights", {}], ["/v1/idle", { action: "restart", idleMinutes: 30 }], ["/v1/idle", { action: "sleep", idleMinutes: 1 }], ["/v1/idle", { action: "sleep", idleMinutes: "30; reboot" }],
    ["/v1/space/clean", { at: 1, ids: [] }], ["/v1/space/clean", { at: 1, ids: ["x".repeat(300_000)] }]] as const) expect((await post(path, body)).code).toBe(400);
  for (const path of ["/v1/lights", "/v1/idle", "/v1/space/scan", "/v1/space/clean"]) expect((await call(path, { method: "POST", body: "{}" }, "Bearer no")).status).toBe(401);
  for (const action of [pc.whenIdle, pc.lights, pc.space.clean]) expect(action).not.toHaveBeenCalled();
});

it("counts working agents per folder, with the repository and its icon", async () => {
  const home = mkdtempSync(join(tmpdir(), "phone-home-"));
  try {
    const now = Date.now();
    const write = (path: string, content: string | Buffer) => {
      mkdirSync(join(home, path, ".."), { recursive: true });
      writeFileSync(join(home, path), content);
    };
    const session = (path: string, cwd: string, minutesAgo: number, first = "") => {
      write(path, `${JSON.stringify({ type: "summary", first })}\n${JSON.stringify({ cwd, message: "private text" })}\n`);
      utimesSync(join(home, path), new Date(now - minutesAgo * 60_000), new Date(now - minutesAgo * 60_000));
    };
    // atlas is a repository with an icon, and atlas-fix one of its worktrees.
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("atlas")]);
    write("code/atlas/.git/HEAD", "");
    write("code/atlas/icon.png", png);
    write("code/atlas-fix/.git", `gitdir: ${home}/code/atlas/.git/worktrees/atlas-fix\n`);
    write("code/fake/.git/HEAD", "");
    write("code/fake/icon.png", "not a picture");
    // Two sessions in one folder. The first is quiet itself, but its two helpers are writing: still one agent.
    session(".claude/projects/a/1.jsonl", `${home}/code/atlas-fix/src`, 9);
    session(".claude/projects/a/1/subagents/agent-x.jsonl", `${home}/code/atlas-fix/src`, 1);
    session(".claude/projects/a/1/subagents/agent-y.jsonl", `${home}/code/atlas-fix/src`, 1);
    session(".claude/projects/a/2.jsonl", `${home}/code/atlas-fix/src`, 0.5);
    session(".claude/projects/b/3.jsonl", `${home}/code/old`, 120);
    session(".codex/sessions/2026/12/x.jsonl", `${home}/code/fake`, 5);
    session(".claude/projects/c/4.jsonl", `${home}/long-start`, 10, "a".repeat(200_000));
    const agents = await recentAgents(home, now);
    expect(agents).toEqual([
      { tool: "claude", project: "src", idleSeconds: 30, working: 2, repo: "atlas", icon: expect.stringMatching(/^[a-f0-9]{16}$/) as string, id: expect.stringMatching(/^[a-f0-9]{16}$/) as string, chats: [] },
      { tool: "codex", project: "fake", idleSeconds: 300, working: 0, repo: "fake", icon: null, id: expect.stringMatching(/^[a-f0-9]{16}$/) as string, chats: [] },
      { tool: "claude", project: "long-start", idleSeconds: 600, working: 0, repo: null, icon: null, id: expect.stringMatching(/^[a-f0-9]{16}$/) as string, chats: [] },
    ]);
    const answer = await call(`/v1/icon/${agents[0]?.icon}`);
    expect(answer.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(png);
    expect((await call(`/v1/icon/${agents[0]?.icon}`, {}, "Bearer no")).status).toBe(401);
    for (const name of ["0".repeat(16), "..%2F..%2Fetc%2Fpasswd", ""]) expect((await call(`/v1/icon/${name}`)).status).toBe(404);
    expect(await recentAgents(join(home, "missing"), now)).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("answers with the last finished scan instead of waiting for a slow one", async () => {
  let finish: (found: string[] | null) => void = () => {};
  const scan = createScanner(() => new Promise<string[] | null>((resolve) => { finish = resolve; }), 0);
  expect(await scan(1)).toEqual({ scanning: true, value: null });
  finish(["atlas"]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(await scan(1)).toEqual({ scanning: false, value: ["atlas"] });
});
