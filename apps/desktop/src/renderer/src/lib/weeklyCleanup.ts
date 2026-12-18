import type { CleanupPreview } from "@vmc/shared";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function cleanupCheckKey(host: string, user: string): string {
  return `vmc:cleanup-check:${JSON.stringify([host.trim().toLowerCase(), user.trim()])}`;
}

export function weeklyCleanupStatus(raw: string | null, now: number): { lastCheck: number | null; due: boolean } {
  const at = Number(raw);
  const lastCheck = Number.isSafeInteger(at) && at > 0 && at <= now ? at : null;
  return { lastCheck, due: lastCheck === null || now - lastCheck >= WEEK_MS };
}

export function countsAsWeeklyCheck(result: CleanupPreview): boolean {
  return result.status === "ready" && result.caches.length > 0 && result.caches.every((cache) => cache.state !== "skipped");
}

export function readCleanupCheck(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveCleanupCheck(key: string, at: number): void {
  try {
    localStorage.setItem(key, String(at));
  } catch {
    // The current scan still works if browser storage is unavailable.
  }
}
