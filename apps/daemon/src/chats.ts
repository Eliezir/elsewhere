import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PhoneChat } from "@vmc/shared/phone";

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
 * Finds the T3 Code chat behind each session. T3 has no public way to ask, so this reads its database, read only.
 * Nothing is found without T3, or after an update that moved things around: the links just aren't there then.
 */
export async function chatsOf(sessions: string[], home: string): Promise<Map<string, PhoneChat>> {
  if (sessions.length === 0) return new Map();
  const folder = join(home, ".t3/userdata");
  try {
    const environment = (await readFile(join(folder, "environment-id"), "utf8")).trim();
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(folder, "statev2.sqlite"), { readOnly: true });
    try {
      const rows = db.prepare(query(sessions.length)).all(...sessions) as { session: string; id: string; title: string; state: PhoneChat["state"] }[];
      return new Map(rows.map(({ session, id, title, state }) => [session, { link: chatLink(environment, id), title: title.slice(0, 200), state }]));
    } finally {
      db.close();
    }
  } catch {
    return new Map();
  }
}
