import type { MacHomePresence, RgbPresence, RgbResult } from "@vmc/shared/rgb";

export interface RgbObservation {
  enabled: boolean;
  manualOverride: boolean;
  mode: "work" | "game" | "unknown";
  modeGeneration: number;
  /** A paired Mac lighting session. Connected means someone is actively using it. */
  remote: RgbPresence;
  /** Whether the owner's Mac answers on the home network. */
  home: MacHomePresence;
  /** Changes each time the Mac leaves home; Lights Off is sent at most once per away period. */
  awayGeneration: number;
  /** A real Windows interactive idle sample. Null is not idle. */
  localIdleSeconds: number | null;
}

export type RgbEligibility = "disabled" | "manual-override" | "game-mode" | "mac-connected" | "at-home" | "presence-unknown" | "input-unverified" | "waiting-for-idle" | "ready";
export function rgbEligibility(o: RgbObservation): RgbEligibility {
  if (!o.enabled) return "disabled";
  if (o.manualOverride) return "manual-override";
  if (o.mode === "game") return "game-mode";
  if (o.remote === "connected") return "mac-connected";
  if (o.home === "home") return "at-home";
  if (o.home !== "away") return "presence-unknown";
  if (o.localIdleSeconds === null || !Number.isSafeInteger(o.localIdleSeconds) || o.localIdleSeconds < 0) return "input-unverified";
  if (o.localIdleSeconds < 600) return "waiting-for-idle";
  return "ready";
}

export function createRgbAutomation(apply: (guard: () => boolean) => Promise<RgbResult>, observe: () => RgbObservation) {
  let pending = false;
  let attemptedForAway: number | null = null;

  async function sample(): Promise<RgbEligibility | "already-requested" | "request-failed"> {
    const observation = observe();
    const state = rgbEligibility(observation);
    if (state !== "ready") return state;
    if (pending || attemptedForAway === observation.awayGeneration) return "already-requested";
    pending = true;
    let armed = false;
    try {
      const result = await apply(() => {
        const latest = observe();
        if (armed || rgbEligibility(latest) !== "ready" ||
            latest.modeGeneration !== observation.modeGeneration || latest.awayGeneration !== observation.awayGeneration) return false;
        armed = true;
        attemptedForAway = latest.awayGeneration;
        return true;
      });
      if (result.status === "requested" && armed) return "already-requested";
      return result.status === "cancelled" || result.status === "busy" ? rgbEligibility(observe()) : "request-failed";
    } catch {
      return "request-failed";
    } finally {
      pending = false;
    }
  }
  return { sample };
}
