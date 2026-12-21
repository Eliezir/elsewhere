import { PublishedSleepSchema, type LinkSleep, type PublishedSleep } from "@vmc/shared";

/** Added to the regular connection check. The age uses one clock, WSL's own, on both sides. */
export const HOST_SLEEP_SCRIPT = `
echo "@@SLEEP"
f="$HOME/.vmc/auto-sleep.json"
if [ -f "$f" ]; then echo "$(( $(date +%s) - $(stat -c %Y "$f" 2>/dev/null || echo 0) ))"; head -c 2000 "$f"; fi
`;

/** Older than this, the Windows app is closed or stuck and its last word no longer counts. */
const MAX_AGE_SECONDS = 180;
const EARLY_MS = 10_000;

export interface HostSleepReport { status: PublishedSleep; ageMs: number }

export function parseHostSleep(output: string): HostSleepReport | null {
  const match = /^@@SLEEP\r?\n(-?\d+)\r?\n(\{.*\})\s*$/ms.exec(output);
  if (!match?.[1] || !match[2]) return null;
  const age = Number(match[1]);
  if (age < -5 || age > MAX_AGE_SECONDS) return null;
  try {
    const status = PublishedSleepSchema.safeParse(JSON.parse(match[2]));
    return status.success ? { status: status.data, ageMs: Math.max(0, age) * 1000 } : null;
  } catch {
    return null;
  }
}

/** The soonest the PC could sleep on its own, on this Mac's clock. A busy PC needs a full quiet wait first. */
function earliestSleep({ status, ageMs }: HostSleepReport, now: number): number | null {
  if (status.mode !== "sleep" || status.hold === "not-work") return null;
  return now - ageMs + (status.sleepInMs ?? (status.idleMinutes + 1) * 60_000);
}

/** Remembers what the PC last said, to tell sleep from a lost connection once it stops answering. */
export function createHostSleepTracker() {
  let report: { status: PublishedSleep; sleepAt: number | null } | null = null;
  let requestedAt: number | null = null;
  let verdict: LinkSleep | null = null;

  return {
    clear(): void {
      report = null;
      requestedAt = null;
      verdict = null;
    },
    /** This Mac asked the PC to sleep. */
    requested(now: number): void {
      requestedAt = now;
    },
    current: () => report?.status ?? null,
    answered(next: HostSleepReport | null, now: number): LinkSleep | null {
      if (verdict !== null) requestedAt = null;
      // A request that did nothing must not explain a later disconnection.
      if (requestedAt !== null && now - requestedAt > 60_000) requestedAt = null;
      verdict = null;
      report = next && { status: next.status, sleepAt: earliestSleep(next, now) };
      return next?.status.phase === "countdown" && report?.sleepAt != null ? { state: "soon", at: report.sleepAt } : null;
    },
    /** `peerOffline` is Tailscale's own word that the PC, and not this Mac, is off the network. */
    async silent(now: number, peerOffline: () => Promise<boolean>): Promise<LinkSleep | null> {
      if (verdict?.state === "asleep") return verdict;
      if (requestedAt !== null) return verdict = { state: "asleep", at: requestedAt };
      const sleepAt = report?.sleepAt ?? null;
      if (report === null || sleepAt === null || now < sleepAt - EARLY_MS) return verdict;
      if (report.status.phase === "countdown") return verdict = { state: "asleep", at: sleepAt };
      if (verdict === null && await peerOffline().catch(() => false)) verdict = { state: "probably", at: null };
      return verdict;
    },
  };
}
