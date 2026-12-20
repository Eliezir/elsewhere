import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { CLEANUP_CACHES, type CleanupCacheEstimate, type WeeklyCleanupReview } from "@vmc/shared";
import { getCleanupPreview } from "./cleanupPreview";
import { getForwardConfig } from "./forwardLoop";
import { sendWeeklyCleanupNotification } from "./notifications";
import { getPrefs } from "./prefs";
import { cleanupTargetKey, createWeeklyCleanupController } from "./weeklyCleanupController";

const MAX_RECORDS = 32;
const MAX_STATE_BYTES = 65_536;
const path = () => join(process.env.VMC_HOME ?? join(homedir(), ".vm-companion"), "weekly-cleanup-v1.json");

function parseReview(raw: unknown): WeeklyCleanupReview | null {
  if (!raw || typeof raw !== "object") return null;
  const { at, caches, freeBytes } = raw as Record<string, unknown>;
  if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0 ||
      !Array.isArray(caches) || caches.length !== Object.keys(CLEANUP_CACHES).length ||
      (freeBytes !== null && (typeof freeBytes !== "number" || !Number.isSafeInteger(freeBytes) || freeBytes < 0))) return null;
  const ids = new Set(Object.keys(CLEANUP_CACHES));
  const rows: CleanupCacheEstimate[] = [];
  for (const value of caches) {
    const item = value as Partial<CleanupCacheEstimate> | null;
    if (!item || typeof item.id !== "string" || !ids.delete(item.id)) return null;
    if (item.state === "missing") rows.push({ id: item.id, state: "missing" });
    else if (item.state === "measured" && typeof item.bytes === "number" && Number.isSafeInteger(item.bytes) && item.bytes >= 0) {
      const modifiedAtMs = item.modifiedAtMs;
      const knownDate = typeof modifiedAtMs === "number" && Number.isSafeInteger(modifiedAtMs) && Math.abs(modifiedAtMs) <= 8.64e15;
      rows.push({ id: item.id, state: "measured", bytes: item.bytes, ...(knownDate ? { modifiedAtMs } : {}) });
    } else return null;
  }
  return { at, caches: rows, freeBytes };
}

async function load(): Promise<Map<string, WeeklyCleanupReview>> {
  const raw = await readFile(path(), "utf8").catch(() => "");
  const records = new Map<string, WeeklyCleanupReview>();
  if (raw.length > MAX_STATE_BYTES) return records;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return records;
    for (const pair of data.slice(0, MAX_RECORDS)) {
      if (!Array.isArray(pair) || typeof pair[0] !== "string" || pair[0].length > 512) continue;
      const review = parseReview(pair[1]);
      if (review) records.set(pair[0], review);
    }
  } catch {
    // Missing/malformed state cannot certify a scan.
  }
  return records;
}

let saves = Promise.resolve();
export const weeklyCleanup = createWeeklyCleanupController({
  now: Date.now,
  read: async (target) => (await load()).get(cleanupTargetKey(target)) ?? null,
  save: (target, review) => {
    const request = saves.then(async () => {
      const file = path();
      const temp = file + "." + randomUUID() + ".tmp";
      const records = await load();
      records.set(cleanupTargetKey(target), review);
      const recent = [...records].sort((a, b) => b[1].at - a[1].at).slice(0, MAX_RECORDS);
      await mkdir(join(file, ".."), { recursive: true });
      await writeFile(temp, JSON.stringify(recent) + "\n", { mode: 0o600, flag: "wx" });
      try {
        await rename(temp, file);
      } finally {
        await unlink(temp).catch(() => undefined);
      }
    });
    saves = request.catch(() => undefined);
    return request;
  },
  scan: getCleanupPreview,
  notify: sendWeeklyCleanupNotification,
  selection: () => {
    const config = getForwardConfig();
    return getPrefs().notifyDisk && config.kind === "pc" && config.target !== null
      ? { target: config.target, name: config.name ?? "Your Windows PC" }
      : null;
  },
});
