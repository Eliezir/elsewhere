export const CLEANUP_CACHES = {
  npm: { label: "npm download cache", path: "~/.npm/_cacache" },
  pip: { label: "pip download cache", path: "~/.cache/pip" },
  nodeGyp: { label: "node-gyp build cache", path: "~/.cache/node-gyp" },
} as const;

export type CleanupCacheId = keyof typeof CLEANUP_CACHES;
export type CleanupCacheEstimate =
  | { id: CleanupCacheId; state: "measured"; bytes: number; modifiedAtMs?: number }
  | { id: CleanupCacheId; state: "missing" | "skipped" };

export type CleanupPreview =
  | { status: "ready"; caches: CleanupCacheEstimate[]; freeBytes?: number }
  | { status: "unavailable"; reason: string };

export interface WeeklyCleanupReview {
  at: number;
  caches: CleanupCacheEstimate[];
  freeBytes: number | null;
}

export type LocalAppCacheSize =
  | { status: "ready"; bytes: number }
  | { status: "unsupported" | "unavailable" };

export type LocalAppCacheClear =
  | { status: "cleared"; beforeBytes: number; remainingBytes: number }
  | { status: "cancelled" | "busy" | "unsupported" | "unavailable" | "unverified" | "cleared-unmeasured" | "empty" };
