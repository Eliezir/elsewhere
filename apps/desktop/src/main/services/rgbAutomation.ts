import type { RgbPresence, RgbResult } from "@vmc/shared/rgb";

export interface RgbObservation {
  enabled: boolean;
  manualOverride: boolean;
  mode: "work" | "game" | "unknown";
  modeGeneration: number;
  presence: RgbPresence;
  sessionGeneration: number;
  /** A real Windows interactive idle sample. Null is not idle. */
  localIdleSeconds: number | null;
}

type RgbEligibility = "disabled" | "manual-override" | "not-work-mode" | "mac-connected" | "connection-unknown" | "input-unverified" | "waiting-for-idle" | "ready";
export function rgbEligibility(o: RgbObservation): RgbEligibility {
  if (!o.enabled) return "disabled";
  if (o.manualOverride) return "manual-override";
  if (o.mode !== "work") return "not-work-mode";
  if (o.presence === "connected") return "mac-connected";
  if (o.presence !== "disconnected") return "connection-unknown";
  if (o.localIdleSeconds === null || !Number.isSafeInteger(o.localIdleSeconds) || o.localIdleSeconds < 0) return "input-unverified";
  if (o.localIdleSeconds < 600) return "waiting-for-idle";
  return "ready";
}

export function createRgbAutomation(apply: (guard: () => boolean) => Promise<RgbResult>, observe: () => RgbObservation) {
  let pending = false;
  let attemptedForSession: number | null = null;

  async function sample(): Promise<RgbEligibility | "already-requested" | "request-failed"> {
    const observation = observe();
    const state = rgbEligibility(observation);
    if (state !== "ready") return state;
    if (pending || attemptedForSession === observation.sessionGeneration) return "already-requested";
    pending = true;
    let armed = false;
    try {
      const result = await apply(() => {
        const latest = observe();
        if (armed || rgbEligibility(latest) !== "ready" ||
            latest.modeGeneration !== observation.modeGeneration || latest.sessionGeneration !== observation.sessionGeneration) return false;
        armed = true;
        attemptedForSession = latest.sessionGeneration;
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
