import type { CleanupPreview, VmTarget, WeeklyCleanupReview } from "@vmc/shared";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;

export function cleanupTargetKey(target: VmTarget): string {
  return JSON.stringify([target.host, target.user]);
}

interface WeeklyCleanupSources {
  read: (target: VmTarget) => Promise<WeeklyCleanupReview | null>;
  save: (target: VmTarget, review: WeeklyCleanupReview) => Promise<void>;
  scan: (target: VmTarget) => Promise<CleanupPreview>;
  now: () => number;
  notify: (name: string, review: WeeklyCleanupReview) => void;
  selection: () => { target: VmTarget; name: string } | null;
}

export function createWeeklyCleanupController(sources: WeeklyCleanupSources) {
  const pending = new Map<string, { manual: boolean; result: Promise<CleanupPreview> }>();
  let lastAttempt: { key: string; at: number } | null = null;
  let ticking = false;

  function scan(target: VmTarget, manual: boolean): Promise<CleanupPreview> {
    const key = cleanupTargetKey(target);
    const prior = pending.get(key);
    if (prior) {
      prior.manual ||= manual;
      return prior.result;
    }

    const finish = async (): Promise<CleanupPreview> => {
      const preview = await sources.scan(target);
      if (preview.status !== "ready" || preview.caches.some((item) => item.state === "skipped")) return preview;
      const review: WeeklyCleanupReview = {
        at: sources.now(),
        caches: preview.caches,
        freeBytes: preview.freeBytes ?? null,
      };
      const saved = await sources.save(target, review).then(() => true, () => false);
      const selection = sources.selection();
      if (saved && !pending.get(key)?.manual && selection && cleanupTargetKey(selection.target) === key) {
        sources.notify(selection.name, review);
      }
      return preview;
    };

    // Start in a microtask so synchronous errors do not leave stale map entries.
    const result = Promise.resolve().then(finish).finally(() => pending.delete(key));
    pending.set(key, { manual, result });
    return result;
  }

  async function tick(): Promise<void> {
    if (ticking) return;
    const selection = sources.selection();
    if (!selection) return;
    ticking = true;
    try {
      const target = selection.target;
      const key = cleanupTargetKey(target);
      const review = await sources.read(target);
      if (pending.has(key)) return;
      const now = sources.now();
      const again = sources.selection();
      if (!again || cleanupTargetKey(again.target) !== key) return;
      if (!Number.isSafeInteger(now) || now <= 0) return;
      if (review && review.at <= now && now - review.at < WEEK_MS) return;
      if (lastAttempt?.key === key && lastAttempt.at <= now && now - lastAttempt.at < RETRY_MS) return;
      lastAttempt = { key, at: now };
      await scan(target, false);
    } finally {
      ticking = false;
    }
  }

  return { tick, manual: (target: VmTarget) => scan(target, true), read: sources.read };
}
