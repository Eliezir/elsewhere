import { open, readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import type { PhoneStatus } from "@vmc/shared/phone";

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

/** Sessions written to in the last hour, newest first, one per tool and folder. */
export async function recentAgents(home: string, now = Date.now()): Promise<PhoneStatus["agents"]> {
  const found: { tool: "claude" | "codex"; path: string; at: number }[] = [];
  for (const [tool, root] of [["claude", ".claude/projects"], ["codex", ".codex/sessions"]] as const) {
    const names = await readdir(join(home, root), { recursive: true }).catch(() => []);
    for (const name of names.filter((n) => n.endsWith(".jsonl"))) {
      const path = join(home, root, name);
      const at = await stat(path).then((s) => s.mtimeMs, () => 0);
      if (now - at < RECENT_MS) found.push({ tool, path, at });
    }
  }
  const agents = new Map<string, PhoneStatus["agents"][number]>();
  for (const { tool, path, at } of found.sort((a, b) => b.at - a.at)) {
    const folder = await folderOf(path).catch(() => null);
    const project = folder ? basename(folder) || "/" : "Unknown folder";
    const key = `${tool}:${folder ?? path}`;
    if (!agents.has(key)) agents.set(key, { tool, project, idleSeconds: Math.max(0, Math.round((now - at) / 1000)) });
  }
  return [...agents.values()].slice(0, 20);
}
