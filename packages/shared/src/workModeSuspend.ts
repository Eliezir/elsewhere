import { evaluateWorkModeIdle, type WorkModeIdleDecision, type WorkModeIdleObservation } from "./workModeIdle";

type HostEvidence = Omit<WorkModeIdleObservation, "nowMs">;

interface SuspendSources {
  nowMs(): number;
  collect(): Promise<HostEvidence>;
}

export type SuspendResult =
  | { status: "observed"; decision: WorkModeIdleDecision }
  | { status: "not-armed" | "unavailable" | "ignored" | "vetoed" | "failed" | "requested" };

export type SuspendGuard = (evidence: HostEvidence, stillEligible: () => boolean) => Promise<"requested" | "vetoed">;

/**
 * Action gate only. Not wired to app startup or any OS power API.
 * The host adapter must own the guard: revalidate the authoritative mode,
 * Windows and WSL workload revisions under its action boundary, then call
 * stillEligible immediately before the native suspend request. No queued or
 * detached commands. If the adapter cannot guarantee this boundary, it vetoes.
 */
export function createWorkModeSuspend(sources: SuspendSources, suspendIfCurrent?: SuspendGuard) {
  let tracking: WorkModeIdleDecision["tracking"] = null;
  let generation = 0;
  let active = true;
  let busy = false;
  // An unknown outcome must never trigger an automatic retry.
  let attempted = false;

  function reset(): void {
    generation++;
    tracking = null;
  }

  function stop(): void {
    active = false;
    reset();
  }

  async function sample(): Promise<SuspendResult> {
    if (!active || busy || attempted) return { status: "ignored" };
    busy = true;
    const request = generation;
    const current = () => active && request === generation;
    try {
      const evidence = await sources.collect();
      if (!current()) return { status: "ignored" };
      const decision = evaluateWorkModeIdle(tracking, { ...evidence, nowMs: sources.nowMs() });
      if (decision.status !== "sleep-eligible") {
        tracking = decision.tracking;
        return { status: "observed", decision };
      }
      const finalTracking = tracking;
      tracking = null;
      if (!suspendIfCurrent) return { status: "not-armed" };
      let consumed = false;
      try {
        const result = await suspendIfCurrent(evidence, () => {
          if (consumed || !current()) return false;
          if (evaluateWorkModeIdle(finalTracking, { ...evidence, nowMs: sources.nowMs() }).status !== "sleep-eligible") {
            return false;
          }
          consumed = true;
          attempted = true;
          return true;
        });
        if (result === "requested") {
          attempted = true;
          return { status: consumed ? "requested" : "failed" };
        }
        return { status: consumed ? "failed" : "vetoed" };
      } catch {
        attempted = true;
        return { status: "failed" };
      }
    } catch {
      if (!current()) return { status: "ignored" };
      reset();
      return { status: "unavailable" };
    } finally {
      busy = false;
    }
  }

  return { sample, reset, stop };
}
