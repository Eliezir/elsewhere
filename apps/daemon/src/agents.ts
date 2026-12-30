import { createHash } from "node:crypto";
import { open, readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { WORKING_SECONDS, type PhoneStatus } from "@vmc/shared/phone";
import { chatsOf, openAsks } from "./chats";
import { iconOf } from "./icons";
import { repoOf } from "./repo";

const RECENT_MS = 60 * 60 * 1000;
// A session can start with a long first message, before the folder is written.
const HEAD_BYTES = 512 * 1024;

/** The folder a session runs in. Only this field is read out of the file. */
async function folderOf(path: string): Promise<string | null> {
  const file = await open(path, "r");
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0);
    const raw = /"cwd":("(?:[^"\\]|\\.)*")/.exec(buffer.toString("utf8", 0, bytesRead))?.[1];
    return raw ? (JSON.parse(raw) as string) : null;
  } catch {
    return null;
  } finally {
    await file.close();
  }
}

/** One session can write several files: its helpers get their own, in a folder named after the session. */
const sessionOf = (name: string) => name.replace(/\.jsonl$/, "").replace(/\/subagents\/.*$/, "");

/** The name the tool itself gives the session. Codex puts the time in front of it. */
const nameOf = (session: string) => /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.exec(session)?.[0] ?? session;

/** Sessions written to in the last hour, newest first, one entry per tool and folder. */
export async function recentAgents(home: string, now = Date.now()): Promise<PhoneStatus["agents"]> {
  const sessions = new Map<string, { tool: "claude" | "codex"; name: string; path: string; at: number }>();
  for (const [tool, root] of [["claude", ".claude/projects"], ["codex", ".codex/sessions"]] as const) {
    const names = await readdir(join(home, root), { recursive: true }).catch(() => []);
    for (const name of names.filter((n) => n.endsWith(".jsonl"))) {
      const path = join(home, root, name);
      const at = await stat(path).then((s) => s.mtimeMs, () => 0);
      if (now - at >= RECENT_MS) continue;
      const key = `${tool}:${sessionOf(name)}`;
      if (at > (sessions.get(key)?.at ?? 0)) sessions.set(key, { tool, name: nameOf(sessionOf(name)), path, at });
    }
  }
  const chats = await chatsOf([...sessions.values()].map(({ name }) => name), home);
  const agents = new Map<string, PhoneStatus["agents"][number]>();
  for (const { tool, name, path, at } of [...sessions.values()].sort((a, b) => b.at - a.at)) {
    const folder = await folderOf(path).catch(() => null);
    const idleSeconds = Math.max(0, Math.round((now - at) / 1000));
    const working = idleSeconds < WORKING_SECONDS ? 1 : 0;
    const key = `${tool}:${folder ?? path}`;
    const chat = chats.get(name);
    const known = agents.get(key);
    if (known) {
      known.working = (known.working ?? 0) + working;
      if (chat && !known.chats?.some(({ link }) => link === chat.link)) known.chats = [...(known.chats ?? []), chat];
      continue;
    }
    const repo = folder ? await repoOf(folder) : null;
    agents.set(key, { tool, project: folder ? basename(folder) || "/" : "Unknown folder", idleSeconds, working, repo: repo?.name ?? null, icon: repo ? await iconOf(repo) : null,
      id: createHash("sha256").update(key).digest("hex").slice(0, 16), chats: chat ? [chat] : [] });
  }
  return [...agents.values()].slice(0, 20);
}

/** The chats that wait for an answer, with their project's name and picture. */
export async function waitingAsks(home: string): Promise<PhoneStatus["asks"]> {
  return Promise.all((await openAsks(home)).map(async ({ folder, ...ask }) => {
    const repo = folder ? await repoOf(folder) : null;
    return { ...ask, project: repo?.name ?? (folder ? basename(folder) : ""), icon: repo ? await iconOf(repo) : null };
  }));
}
