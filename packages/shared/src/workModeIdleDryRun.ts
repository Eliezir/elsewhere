import { evaluateWorkModeIdle, type WorkModeIdleDecision, type WorkModeIdleObservation } from "./workModeIdle";

interface DryRunSources {
  /** All sample timestamps must be from this host's monotonic clock. */
  nowMs(): number;
  /** Mode and workload are obtained locally; no client or network-presence signal belongs here. */
  collect(): Promise<Omit<WorkModeIdleObservation, "nowMs">>;
}

export type DryRunResult =
  | { status: "evaluated"; decision: WorkModeIdleDecision }
  | { status: "unavailable" }
  | { status: "ignored" };

/** Inert runner core. Only returns diagnostics and has no power adapter or install hook. */
export function createWorkModeIdleDryRun(sources: DryRunSources) {
  let tracking: WorkModeIdleDecision["tracking"] = null;
  let generation = 0;
  let sampling = false;
  let stopped = false;

  function reset(): void {
    generation++;
    tracking = null;
  }

  function stop(): void {
    stopped = true;
    reset();
  }

  async function sample(): Promise<DryRunResult> {
    if (sampling || stopped) return { status: "ignored" };
    sampling = true;
    const request = generation;
    try {
      const host = await sources.collect();
      if (request !== generation || stopped) return { status: "ignored" };

      // Use the time on completion. A slow collection cannot extend the lifetime of stale evidence.
      const decision = evaluateWorkModeIdle(tracking, { ...host, nowMs: sources.nowMs() });
      tracking = decision.tracking;
      return { status: "evaluated", decision };
    } catch {
      if (request !== generation || stopped) return { status: "ignored" };
      reset();
      return { status: "unavailable" };
    } finally {
      sampling = false;
    }
  }

  return { sample, reset, stop };
}
