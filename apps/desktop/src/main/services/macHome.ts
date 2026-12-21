import { performance } from "node:perf_hooks";
import type { MacHomePresence } from "@vmc/shared/rgb";

export const MAC_PROBE_MS = 60_000;
/** The Mac must be missing for this long, across several probes, before it counts as away. */
export const MAC_AWAY_AFTER_MS = 5 * 60_000;
/** Older results say nothing about now (the PC slept, or probing stopped). */
const RESULT_STALE_MS = 3 * MAC_PROBE_MS;

/**
 * seen: the name answered on the local network.
 * missing: the lookup completed and nobody answered.
 * error: the lookup itself failed or timed out, which is not evidence the Mac left.
 */
export type MacProbe = "seen" | "missing" | "error";

export function createMacHomeDetector(now = () => performance.now()) {
  let lastProbeAt: number | null = null;
  let lastResult: MacProbe | null = null;
  let lastSeenAt: number | null = null;
  let missingSince: number | null = null;
  let lastKnown: "home" | "away" | null = null;
  let awayGeneration = 0;

  function classify(): MacHomePresence {
    const at = now();
    if (lastProbeAt === null || at < lastProbeAt || at - lastProbeAt > RESULT_STALE_MS || lastResult === "error") return "unknown";
    if (lastResult === "seen") return "home";
    if (missingSince !== null && at - missingSince >= MAC_AWAY_AFTER_MS) return "away";
    // Missing for a moment: keep the last answer, but never invent "home" without one.
    return lastSeenAt === null ? "unknown" : "home";
  }

  /** Current presence. Each new away period (after the Mac was last known home) gets a new generation. */
  function read(): { home: MacHomePresence; awayGeneration: number; lastSeenMinutes: number | null } {
    const home = classify();
    if (home === "away" && lastKnown !== "away") awayGeneration++;
    if (home !== "unknown") lastKnown = home;
    const at = now();
    const lastSeenMinutes = lastSeenAt === null || at < lastSeenAt ? null : Math.floor((at - lastSeenAt) / 60_000);
    return { home, awayGeneration, lastSeenMinutes };
  }

  function record(result: MacProbe): void {
    const at = now();
    lastProbeAt = at;
    lastResult = result;
    if (result === "seen") {
      lastSeenAt = at;
      missingSince = null;
    } else if (result === "missing") {
      missingSince ??= at;
    }
    read();
  }

  /** Forget observations (name changed, PC slept). The away generation is kept so one away period is never counted twice. */
  function reset(): void {
    lastProbeAt = null;
    lastResult = null;
    lastSeenAt = null;
    missingSince = null;
  }

  return { record, read, reset };
}

/** Resolves a Bonjour name. Multicast DNS answers only come from the local network, never over Tailscale. */
export async function probeMacName(
  name: string,
  lookup: (host: string) => Promise<unknown>,
  timeoutMs = 5_000,
): Promise<MacProbe> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), timeoutMs); });
  try {
    const result = await Promise.race([lookup(name + ".local").then(() => "seen" as const), deadline]);
    return result === "timeout" ? "error" : result;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    return code === "ENOTFOUND" || code === "ENODATA" ? "missing" : "error";
  } finally {
    clearTimeout(timer);
  }
}
