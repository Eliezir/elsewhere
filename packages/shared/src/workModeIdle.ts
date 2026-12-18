export const WORK_MODE_IDLE_MS = 5 * 60_000;
export const WORK_MODE_MAX_SAMPLE_AGE_MS = 10_000;
export const WORK_MODE_MAX_SAMPLE_GAP_MS = 15_000;

type Mode = "work" | "game" | "unknown";
type Activity = "idle" | "busy" | "unknown";

interface Evidence<T> {
  value: T;
  /** Monotonic timestamp of collection, in the current host epoch. */
  sampledAtMs: number;
  /** Since when this value has continuously held; null if continuity cannot be established. */
  sinceMs: number | null;
}

/**
 * All times are from the same monotonic clock. Start a new epoch at every host
 * runner start, Windows boot, or resume. Producers must surface actual activity
 * boundaries, not claim continuity from two idle point-in-time checks.
 */
export interface WorkModeIdleObservation {
  epoch: string;
  nowMs: number;
  mode: Evidence<Mode>;
  windows: Evidence<Activity>;
  wsl: Evidence<Activity>;
}

interface Tracking {
  epoch: string;
  idleSinceMs: number;
  lastCheckMs: number;
  recheckAfterMs: number | null;
}

type HoldReason = "game-mode" | "work-mode-unverified" | "windows-busy" | "windows-unverified" | "wsl-busy" | "wsl-unverified" | "invalid-clock";

export type WorkModeIdleDecision =
  | { status: "hold"; reason: HoldReason; tracking: null }
  | { status: "waiting"; remainingMs: number; tracking: Tracking }
  | { status: "final-recheck-required"; tracking: Tracking }
  | { status: "sleep-eligible"; tracking: null };

function validTime(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isCurrent<T>(evidence: Evidence<T>, now: number): boolean {
  return validTime(evidence.sampledAtMs) && evidence.sampledAtMs <= now &&
    now - evidence.sampledAtMs <= WORK_MODE_MAX_SAMPLE_AGE_MS;
}

function since<T>(evidence: Evidence<T>, now: number): number | null {
  const start = evidence.sinceMs;
  return isCurrent(evidence, now) && start !== null && validTime(start) && start <= evidence.sampledAtMs ? start : null;
}

function hold(reason: HoldReason): WorkModeIdleDecision {
  return { status: "hold", reason, tracking: null };
}

/** Host-policy seam only: returns eligibility, never installs an agent or sleeps the PC. */
export function evaluateWorkModeIdle(previous: Tracking | null, observation: WorkModeIdleObservation): WorkModeIdleDecision {
  const { epoch, nowMs, mode, windows, wsl } = observation;
  if (!epoch || !validTime(nowMs) || (previous?.epoch === epoch && nowMs < previous.lastCheckMs)) return hold("invalid-clock");
  if (mode.value === "game") return hold("game-mode");
  const workSince = since(mode, nowMs);
  if (mode.value !== "work" || workSince === null) return hold("work-mode-unverified");
  if (windows.value === "busy" && isCurrent(windows, nowMs)) return hold("windows-busy");
  const windowsSince = since(windows, nowMs);
  if (windows.value !== "idle" || windowsSince === null) return hold("windows-unverified");
  if (wsl.value === "busy" && isCurrent(wsl, nowMs)) return hold("wsl-busy");
  const wslSince = since(wsl, nowMs);
  if (wsl.value !== "idle" || wslSince === null) return hold("wsl-unverified");

  const idleEvidenceSince = Math.max(workSince, windowsSince, wslSince);
  const continuous = previous !== null && previous.epoch === epoch &&
    nowMs - previous.lastCheckMs <= WORK_MODE_MAX_SAMPLE_GAP_MS && idleEvidenceSince <= previous.idleSinceMs;
  const idleSinceMs = continuous ? previous.idleSinceMs : nowMs;
  const recheckAfterMs = continuous ? previous.recheckAfterMs : null;
  const tracking = { epoch, idleSinceMs, lastCheckMs: nowMs, recheckAfterMs };
  const remainingMs = WORK_MODE_IDLE_MS - (nowMs - idleSinceMs);

  if (remainingMs > 0) return { status: "waiting", remainingMs, tracking };
  if (recheckAfterMs !== null && [mode, windows, wsl].every((signal) => signal.sampledAtMs > recheckAfterMs)) {
    return { status: "sleep-eligible", tracking: null };
  }
  return { status: "final-recheck-required", tracking: { ...tracking, recheckAfterMs: recheckAfterMs ?? nowMs } };
}
