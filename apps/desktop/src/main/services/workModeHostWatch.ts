import { createWorkModeSuspend, type WorkModeBlocker } from "@vmc/shared";
import type { WindowsInput, WslListing } from "./workModeHostDiagnostic";
import type { WindowsPowerRequests } from "./workModePowerRequests";
import { readWorkModeObservation, type WorkModeObservationSources } from "./workModeObservation";

export interface WorkModeWatchReport {
  status: "dry-run";
  mode: "work" | "game" | "unknown";
  windowsInput: WindowsInput;
  windowsPowerRequests: WindowsPowerRequests;
  wslListing: WslListing;
  blockers: readonly WorkModeBlocker[];
  decision: "hold";
  reason: string;
}

export function createWorkModeHostWatch(source: WorkModeObservationSources) {
  let epoch = 0;
  let lastMode: { key: string; sinceMs: number } | null = null;
  let current: Omit<WorkModeWatchReport, "decision" | "reason"> | null = null;
  const dryRun = createWorkModeSuspend({
    nowMs: source.nowMs,
    collect: async () => {
      const collectionEpoch = epoch;
      const observation = await readWorkModeObservation(source);
      const { mode, windowsInput, windowsPowerRequests, wslListing, blockers, stableModeKey, modeAtMs, windowsAtMs } = observation;
      const nowMs = source.nowMs();
      // A collection invalidated by suspend/stop must not seed the next epoch.
      if (collectionEpoch === epoch) {
        current = { status: "dry-run", mode, windowsInput, windowsPowerRequests, wslListing, blockers };
        if (stableModeKey === null) lastMode = null;
        else if (lastMode?.key !== stableModeKey) lastMode = { key: stableModeKey, sinceMs: modeAtMs };
      }
      return {
        epoch: String(collectionEpoch),
        mode: { value: mode, sampledAtMs: modeAtMs, sinceMs: lastMode?.sinceMs ?? null },
        windows: {
          value: windowsInput === "recent" || windowsPowerRequests === "activity-requested" ? "busy" : "unknown",
          sampledAtMs: windowsAtMs,
          sinceMs: null,
        },
        // Inventory status cannot prove job activity or continuous idleness.
        wsl: { value: "unknown", sampledAtMs: nowMs, sinceMs: null },
      };
    },
  });

  function reset(): void {
    epoch++;
    lastMode = null;
    current = null;
    dryRun.reset();
  }

  async function sample(): Promise<WorkModeWatchReport | null> {
    const result = await dryRun.sample();
    if (result.status === "ignored") return null;
    const base = (result.status === "observed" ? current : null) ?? { status: "dry-run", mode: "unknown", windowsInput: "unknown", windowsPowerRequests: "unavailable", wslListing: "unavailable",
      blockers: ["mode-unverified", "windows-workload-unverified", "wsl-workload-unverified"] as const };
    return {
      ...base,
      decision: "hold",
      // Diagnostics cannot authorize sleep, even if a future collector adds more signals.
      reason: result.status === "observed" && result.decision.status === "hold" ? result.decision.reason : "activity-coverage-incomplete",
    };
  }

  return { sample, reset, stop: () => { reset(); dryRun.stop(); } };
}
