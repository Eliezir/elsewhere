import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { PhoneAsk, PhoneChat } from "@vmc/shared/phone";

/** The chat's page, escaped the way T3 Code does it. T3's own app opens it when it's on the phone. */
export const chatLink = (environment: string, thread: string): string =>
  `https://app.t3.codes/threads/${[environment, thread].map((id) => encodeURIComponent(id).replace(/[.!~*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/")}`;

/**
 * A helper's chat gives way to the chat it works for, unless the helper is the one with a question.
 * The question marks are the session names.
 */
const query = (count: number) => `WITH found AS (
  SELECT json_extract(p.payload_json, '$.nativeThreadRef.nativeId') AS session, t.thread_id AS id, t.updated_at AS at,
    coalesce(json_extract(t.payload_json, '$.lineage.rootThreadId'), t.thread_id) AS root,
    EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests r WHERE r.thread_id = t.thread_id AND r.status = 'pending') AS waiting
  FROM orchestration_v2_projection_provider_threads p JOIN orchestration_v2_projection_threads t ON t.thread_id = p.thread_id
  WHERE json_extract(p.payload_json, '$.nativeThreadRef.nativeId') IN (${Array(count).fill("?").join(",")})
)
SELECT session, c.thread_id AS id, c.title,
  CASE WHEN EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests r WHERE r.thread_id = c.thread_id AND r.status = 'pending') THEN 'waiting'
    WHEN EXISTS (SELECT 1 FROM orchestration_v2_projection_runs r WHERE r.thread_id = c.thread_id AND r.status IN ('queued', 'preparing', 'starting', 'running', 'waiting')) THEN 'working'
    ELSE 'quiet' END AS state
FROM found JOIN orchestration_v2_projection_threads c ON c.thread_id = iif(waiting, id, root)
WHERE c.deleted_at IS NULL ORDER BY found.at`;

/**
 * T3 has no public way to ask, so this reads its database, read only. Null without T3, or after an update that moved things
 * around: what comes from it just isn't there then.
 */
async function askT3<T>(home: string, read: (db: DatabaseSync, environment: string) => T): Promise<T | null> {
  const folder = join(home, ".t3/userdata");
  try {
    const environment = (await readFile(join(folder, "environment-id"), "utf8")).trim();
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(folder, "statev2.sqlite"), { readOnly: true });
    try {
      return read(db, environment);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/** Finds the T3 Code chat behind each session. */
export async function chatsOf(sessions: string[], home: string): Promise<Map<string, PhoneChat>> {
  if (sessions.length === 0) return new Map();
  return await askT3(home, (db, environment) => {
    const rows = db.prepare(query(sessions.length)).all(...sessions) as { session: string; id: string; title: string; state: PhoneChat["state"] }[];
    return new Map(rows.map(({ session, id, title, state }) => [session, { link: chatLink(environment, id), title: title.slice(0, 200), state }]));
  }) ?? new Map<string, PhoneChat>();
}

/**
 * Questions and approvals hold the chat until they're answered. A question sent as a message doesn't: the agent goes on, and a
 * helper's goes to the agent it works for, so only the ones of a main chat count.
 */
const ASKS = `SELECT t.thread_id AS id, t.title, i.payload_json AS item, r.created_at AS at,
    coalesce(json_extract(t.payload_json, '$.worktreePath'), p.workspace_root) AS folder
  FROM orchestration_v2_projection_runtime_requests r
  JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
  JOIN orchestration_v2_projection_turn_items i ON i.node_id = r.node_id AND i.type IN ('user_input_request', 'approval_request')
  LEFT JOIN projection_projects p ON p.project_id = t.project_id
  WHERE r.status = 'pending' AND r.created_at > ? AND OPEN
    AND (json_extract(r.payload_json, '$.responseCapability.type') = 'live' OR json_extract(t.payload_json, '$.lineage.relationshipToParent') IS NOT 'subagent')
UNION ALL
SELECT t.thread_id, t.title, i.payload_json, i.updated_at, coalesce(json_extract(t.payload_json, '$.worktreePath'), p.workspace_root)
  FROM orchestration_v2_projection_runs r
  JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
  JOIN orchestration_v2_projection_turn_items i ON i.thread_id = r.thread_id AND i.type = 'secret_request' AND i.status = 'waiting' AND i.run_id = r.run_id
  LEFT JOIN projection_projects p ON p.project_id = t.project_id
  WHERE r.status IN ('running', 'waiting') AND i.updated_at > ? AND OPEN
ORDER BY at DESC LIMIT 20`.replaceAll("OPEN", "t.deleted_at IS NULL AND t.archived_at IS NULL AND json_extract(t.payload_json, '$.settledAt') IS NULL");
const ASK_DAYS = 7;

/** What the agent wants, in one line. An approval says what kind of thing it's for, but not the command itself. */
function questionOf(item: string): { question: string; more: number } {
  const { type, questions = [], requestKind, label } = JSON.parse(item) as { type: string; questions?: { question?: string }[]; requestKind?: string; label?: string };
  if (type === "secret_request") return { question: `Needs from you: ${label ?? "something only you have"}`, more: 0 };
  if (type === "approval_request") return { question: requestKind === "command" ? "Wants your OK to run a command" : requestKind?.startsWith("file") ? "Wants your OK to change files" : "Wants your OK to go on", more: 0 };
  return { question: questions[0]?.question?.trim() || "Asks you something", more: Math.max(0, questions.length - 1) };
}

const short = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

export type OpenAsk = Omit<PhoneAsk, "project" | "icon"> & { folder: string | null };
/** The chats that wait for an answer, newest first, each once. */
export async function openAsks(home: string, now = Date.now()): Promise<OpenAsk[]> {
  return await askT3(home, (db, environment) => {
    const since = new Date(now - ASK_DAYS * 86_400_000).toISOString();
    const rows = db.prepare(ASKS).all(since, since) as { id: string; title: string; item: string; at: string; folder: string | null }[];
    return [...new Map(rows.reverse().map((row) => [row.id, row])).values()].reverse().map(({ id, title, item, at, folder }) => {
      const { question, more } = questionOf(item);
      return { link: chatLink(environment, id), title: short(title, 200), question: short(question, 300), more, folder, at: Date.parse(at) };
    });
  }) ?? [];
}
