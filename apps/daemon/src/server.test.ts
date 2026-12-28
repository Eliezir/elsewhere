import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { recentAgents } from "./agents";
import { createScanner, type Pc } from "./pc";
import { createPhoneServer } from "./server";

const token = "t".repeat(43);
const pc = {
  status: vi.fn(async () => ({ version: 1 as const, name: "pc", health: null, agents: [], scanning: false, projects: null, sleep: null, idle: { state: "off" as const, action: null, idleMinutes: null, secondsLeft: null }, phone: null })),
  power: vi.fn(async () => ({ ok: true, busy: false, reason: null, error: null })),
  stayOn: vi.fn(async () => ({ state: "off" as const, action: null, idleMinutes: null, secondsLeft: null })),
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
  expect((await call("/v1/stay-on", { method: "POST" })).status).toBe(200);
});

it("lists recent agents by folder name only", async () => {
  const home = mkdtempSync(join(tmpdir(), "phone-home-"));
  try {
    const now = Date.now();
    const session = (path: string, cwd: string, minutesAgo: number, first = "") => {
      const file = join(home, path);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, `${JSON.stringify({ type: "summary", first })}\n${JSON.stringify({ cwd, message: "private text" })}\n`);
      utimesSync(file, new Date(now - minutesAgo * 60_000), new Date(now - minutesAgo * 60_000));
    };
    session(".claude/projects/a/1.jsonl", "/home/dev/atlas", 2);
    session(".claude/projects/a/2.jsonl", "/home/dev/atlas", 1);
    session(".claude/projects/b/3.jsonl", "/home/dev/old", 120);
    session(".codex/sessions/2026/12/x.jsonl", "/home/dev/cayenne", 5);
    session(".claude/projects/c/4.jsonl", "/home/dev/long-start", 10, "a".repeat(200_000));
    expect(await recentAgents(home, now)).toEqual([{ tool: "claude", project: "atlas", idleSeconds: 60 }, { tool: "codex", project: "cayenne", idleSeconds: 300 }, { tool: "claude", project: "long-start", idleSeconds: 600 }]);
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
