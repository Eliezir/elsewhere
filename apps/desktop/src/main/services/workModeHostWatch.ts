import { createWorkModeSuspend, type PcModeSelection, type PcModeSelectionRecord } from "@vmc/shared";
import { classifyWindowsInput, classifyWslListing, type WindowsInput, type WslListing } from "./workModeHostDiagnostic";
import { classifyWindowsPowerRequests, type WindowsPowerRequests } from "./workModePowerRequests";

interface WatchSources {
  nowMs(): number;
  readModeSelection(): Promise<PcModeSelection>;
  readWindowsIdleState(threshold: number): string;
  listRunningWsl(): Promise<string>;
  readWindowsPowerRequests(): Promise<string>;
}

export interface WorkModeWatchReport {
  status: "dry-run";
  mode: "work" | "game" | "unknown";
  windowsInput: WindowsInput;
  windowsPowerRequests: WindowsPowerRequests;
  wslListing: WslListing;
  decision: "hold";
  reason: string;
}

function recordKey(record: PcModeSelectionRecord | null): string | null {
  return record ? `${record.mode}:${record.selectedAtMs}` : null;
}

export function createWorkModeHostWatch(source: WatchSources) {
  let epoch = 0;
  let lastMode: { key: string; sinceMs: number } | null = null;
  let current: Omit<WorkModeWatchReport, "decision" | "reason"> | null = null;
  const dryRun = createWorkModeSuspend({
    nowMs: source.nowMs,
    collect: async () => {
      const collectionEpoch = epoch;
      // Sample Windows input at collection time, not after the WSL list returns.
      const windowsAt = source.nowMs();
      const windowsInput = classifyWindowsInput(source.readWindowsIdleState);
      const requestsAt = source.nowMs();
      const [selected, listing, requests] = await Promise.allSettled([
        Promise.resolve().then(async () => ({ state: await source.readModeSelection(), sampledAtMs: source.nowMs() })),
        Promise.resolve().then(() => source.listRunningWsl()),
        Promise.resolve().then(() => source.readWindowsPowerRequests()),
      ]);
      const ready = selected.status === "fulfilled" && selected.value.state.status === "ready" ? selected.value.state.record : null;
      const wslListing = listing.status === "fulfilled" ? classifyWslListing(listing.value) : "unavailable";
      const windowsPowerRequests = requests.status === "fulfilled" ? classifyWindowsPowerRequests(requests.value) : "unavailable";
      const mode = ready?.mode ?? "unknown";
      const nowMs = source.nowMs();
      const modeAt = selected.status === "fulfilled" ? selected.value.sampledAtMs : nowMs;
      const key = recordKey(ready);
      // A collection invalidated by suspend/stop must not seed the next epoch.
      if (collectionEpoch === epoch) {
        current = { status: "dry-run", mode, windowsInput, windowsPowerRequests, wslListing };
        if (key === null) lastMode = null;
        else if (lastMode?.key !== key) lastMode = { key, sinceMs: modeAt };
      }
      return {
        epoch: String(collectionEpoch),
        mode: { value: mode, sampledAtMs: modeAt, sinceMs: lastMode?.sinceMs ?? null },
        windows: {
          value: windowsInput === "recent" || windowsPowerRequests === "activity-requested" ? "busy" : "unknown",
          sampledAtMs: windowsPowerRequests === "activity-requested" ? requestsAt : windowsAt,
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
    const base = (result.status === "observed" ? current : null) ?? { status: "dry-run", mode: "unknown", windowsInput: "unknown", windowsPowerRequests: "unavailable", wslListing: "unavailable" };
    return {
      ...base,
      decision: "hold",
      // Diagnostics cannot authorize sleep, even if a future collector adds more signals.
      reason: result.status === "observed" && result.decision.status === "hold" ? result.decision.reason : "activity-coverage-incomplete",
    };
  }

  return { sample, reset, stop: () => { reset(); dryRun.stop(); } };
}
