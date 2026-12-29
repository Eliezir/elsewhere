import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PhoneChatSchema } from "@vmc/shared/phone";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chatLink, chatsOf } from "./chats";

const home = mkdtempSync(join(tmpdir(), "chats-"));
const data = join(home, ".t3/userdata");
let db: DatabaseSync;

function chat(id: string, session: string, { root = id, run = "completed", asks = false, deleted = false } = {}) {
  db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, '2026-01-01', ?, ?)").run(id, `Title of ${id}`, deleted ? "2026-01-02" : null, JSON.stringify({ lineage: { rootThreadId: root } }));
  db.prepare("INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, ?)").run(id, JSON.stringify({ nativeThreadRef: { nativeId: session } }));
  db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?)").run(id, run);
  db.prepare("INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?)").run(id, asks ? "pending" : "resolved");
}

beforeAll(() => {
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "environment-id"), "pc-1\n");
  db = new DatabaseSync(join(data, "statev2.sqlite"));
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, title TEXT, updated_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runs (thread_id TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, status TEXT);`);
  chat("thread:main", "s-main", { run: "running" });
  chat("helper", "s-helper", { root: "thread:main" });
  chat("asking", "s-asking", { root: "thread:main", run: "running", asks: true });
  chat("done", "s-done");
  chat("gone", "s-gone", { deleted: true });
});
afterAll(() => {
  db.close();
  rmSync(home, { recursive: true, force: true });
});

it("finds the chat behind each session, and the main one behind a helper", async () => {
  const main = { link: "https://app.t3.codes/threads/pc-1/thread%3Amain", title: "Title of thread:main", state: "working" };
  const found = await chatsOf(["s-main", "s-helper", "s-asking", "s-done", "s-gone", "s-terminal"], home);
  expect(Object.fromEntries(found)).toEqual({
    "s-main": main,
    "s-helper": main,
    "s-asking": { link: "https://app.t3.codes/threads/pc-1/asking", title: "Title of asking", state: "waiting" },
    "s-done": { link: "https://app.t3.codes/threads/pc-1/done", title: "Title of done", state: "quiet" },
  });
  for (const one of found.values()) expect(PhoneChatSchema.parse(one)).toEqual(one);
});

it("finds nothing without T3, or when T3 keeps its chats differently", async () => {
  expect((await chatsOf(["s-main"], join(home, "missing"))).size).toBe(0);
  const other = join(home, "other/.t3/userdata");
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, "environment-id"), "pc-1");
  new DatabaseSync(join(other, "statev2.sqlite")).close();
  expect((await chatsOf(["s-main"], join(home, "other"))).size).toBe(0);
});

it("escapes a link the way T3 does", () => {
  expect(chatLink("a", "command%3A1.(x)")).toBe("https://app.t3.codes/threads/a/command%253A1%2E%28x%29");
  expect(PhoneChatSchema.safeParse({ link: "https://evil.test/threads/a/b", title: "", state: "quiet" }).success).toBe(false);
});
