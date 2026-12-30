import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PhoneAskSchema, PhoneChatSchema } from "@vmc/shared/phone";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chatLink, chatsOf, openAsks } from "./chats";

const home = mkdtempSync(join(tmpdir(), "chats-"));
const data = join(home, ".t3/userdata");
let db: DatabaseSync;

function chat(id: string, session: string, { root = id, run = "completed", asks = false, deleted = false, folder = null as string | null, settled = false } = {}) {
  db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'p1', ?, '2026-01-01', NULL, ?, ?)")
    .run(id, `Title of ${id}`, deleted ? "2026-01-02" : null, JSON.stringify({ worktreePath: folder, settledAt: settled ? "2026-01-02" : null, lineage: { rootThreadId: root, relationshipToParent: root === id ? null : "subagent" } }));
  db.prepare("INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, ?)").run(id, JSON.stringify({ nativeThreadRef: { nativeId: session } }));
  db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?)").run(`run-${id}`, id, run);
  if (asks) ask(id, { type: "user_input_request", questions: [{ question: "Which one?" }] });
}

function ask(id: string, item: { type: string } & Record<string, unknown>, { at = "2026-01-05T10:00:00.000Z", reply = "live", status = "pending" } = {}) {
  const node = `${id}-${at}`;
  if (item.type !== "secret_request") db.prepare("INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, ?, ?, ?)").run(id, node, status, at, JSON.stringify({ responseCapability: { type: reply } }));
  db.prepare("INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, `run-${id}`, node, item.type, status === "pending" ? "waiting" : "completed", at, JSON.stringify(item));
}

beforeAll(() => {
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "environment-id"), "pc-1\n");
  db = new DatabaseSync(join(data, "statev2.sqlite"));
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, project_id TEXT, title TEXT, updated_at TEXT, archived_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, node_id TEXT, status TEXT, created_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items (thread_id TEXT, run_id TEXT, node_id TEXT, type TEXT, status TEXT, updated_at TEXT, payload_json TEXT);
    CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT);
    INSERT INTO projection_projects VALUES ('p1', '/code/atlas');`);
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

it("lists the open questions of the last week, each chat once, with the newest first", async () => {
  chat("many", "s-many", { run: "waiting", folder: "/work/atlas-fix" });
  ask("many", { type: "user_input_request", questions: [{ question: "Old one?" }] }, { at: "2026-01-05T11:00:00.000Z" });
  ask("many", { type: "user_input_request", questions: [{ question: ` ${"long ".repeat(100)}` }, { question: "And?" }] }, { at: "2026-01-05T12:00:00.000Z" });
  chat("command", "s-command", { run: "waiting" });
  ask("command", { type: "approval_request", requestKind: "command", prompt: "rm -rf secret" }, { at: "2026-01-05T09:00:00.000Z" });
  chat("secret", "s-secret", { run: "running" });
  ask("secret", { type: "secret_request", label: "Expo token" }, { at: "2026-01-05T08:00:00.000Z" });
  chat("message", "s-message");
  ask("message", { type: "user_input_request", questions: [{ question: "Still there?" }] }, { at: "2026-01-05T07:00:00.000Z", reply: "message" });
  // A helper's message goes to its own agent, and the rest is over.
  chat("helper-message", "s-hm", { root: "message" });
  ask("helper-message", { type: "user_input_request", questions: [{ question: "No" }] }, { reply: "message" });
  chat("answered", "s-answered");
  ask("answered", { type: "user_input_request", questions: [{ question: "No" }] }, { status: "resolved" });
  chat("settled", "s-settled", { asks: true, settled: true });
  chat("deleted", "s-deleted", { asks: true, deleted: true });
  chat("ended", "s-ended");
  ask("ended", { type: "secret_request", label: "No" });
  chat("old", "s-old");
  ask("old", { type: "user_input_request", questions: [{ question: "No" }] }, { at: "2025-12-01T00:00:00.000Z" });
  const asks = await openAsks(home, Date.parse("2026-01-06T00:00:00.000Z"));
  expect(asks.map(({ title, question, more, folder }) => [title, question.length > 100 ? question.length : question, more, folder])).toEqual([
    ["Title of many", 300, 1, "/work/atlas-fix"], ["Title of asking", "Which one?", 0, "/code/atlas"], ["Title of command", "Wants your OK to run a command", 0, "/code/atlas"],
    ["Title of secret", "Needs from you: Expo token", 0, "/code/atlas"], ["Title of message", "Still there?", 0, "/code/atlas"],
  ]);
  for (const { folder, ...one } of asks) expect(PhoneAskSchema.parse({ ...one, project: folder, icon: null })).toMatchObject(one);
});

it("finds nothing without T3, or when T3 keeps its chats differently", async () => {
  expect((await chatsOf(["s-main"], join(home, "missing"))).size).toBe(0);
  const other = join(home, "other/.t3/userdata");
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, "environment-id"), "pc-1");
  new DatabaseSync(join(other, "statev2.sqlite")).close();
  expect((await chatsOf(["s-main"], join(home, "other"))).size).toBe(0);
  expect(await openAsks(join(home, "other"))).toEqual([]);
});

it("escapes a link the way T3 does", () => {
  expect(chatLink("a", "command%3A1.(x)")).toBe("https://app.t3.codes/threads/a/command%253A1%2E%28x%29");
  expect(PhoneChatSchema.safeParse({ link: "https://evil.test/threads/a/b", title: "", state: "quiet" }).success).toBe(false);
});
