import { createWorkModeIdleDryRun, type PcModeSelection, type PcModeSelectionRecord } from "@vmc/shared";
import { classifyWindowsInput, classifyWslListing, type WindowsInput, type WslListing } from "./workModeHostDiagnostic";

interface WatchSources {
  nowMs(): number;
  readModeSelection(): Promise<PcModeSelection>;
  readWindowsIdleState(threshold: number): string;
  listRunningWsl(): Promise<string>;
}

export interface WorkModeWatchReport {
  status: "dry-run";
  mode: "work" | "game" | "unknown";
  windowsInput: WindowsInput;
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
  const dryRun = createWorkModeIdleDryRun({
    nowMs: source.nowMs,
    collect: async () => {
      const collectionEpoch = epoch;
      // Sample Windows input at collection time, not after the WSL list returns.
      const windowsAt = source.nowMs();
      const windowsInput = classifyWindowsInput(source.readWindowsIdleState);
      const [selected, listing] = await Promise.allSettled([
        Promise.resolve().then(async () => ({ state: await source.readModeSelection(), sampledAtMs: source.nowMs() })),
        Promise.resolve().then(() => source.listRunningWsl()),
      ]);
      const ready = selected.status === "fulfilled" && selected.value.state.status === "ready" ? selected.value.state.record : null;
      const wslListing = listing.status === "fulfilled" ? classifyWslListing(listing.value) : "unavailable";
      const mode = ready?.mode ?? "unknown";
      const nowMs = source.nowMs();
      const modeAt = selected.status === "fulfilled" ? selected.value.sampledAtMs : nowMs;
      const key = recordKey(ready);
      // A collection invalidated by suspend/stop must not seed the next epoch.
      if (collectionEpoch === epoch) {
        current = { status: "dry-run", mode, windowsInput, wslListing };
        if (key === null) lastMode = null;
        else if (lastMode?.key !== key) lastMode = { key, sinceMs: modeAt };
      }
      return {
        epoch: String(collectionEpoch),
        mode: { value: mode, sampledAtMs: modeAt, sinceMs: lastMode?.sinceMs ?? null },
        windows: { value: windowsInput === "recent" ? "busy" : "unknown", sampledAtMs: windowsAt, sinceMs: null },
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
    const base = (result.status === "evaluated" ? current : null) ?? { status: "dry-run", mode: "unknown", windowsInput: "unknown", wslListing: "unavailable" };
    return {
      ...base,
      decision: "hold",
      // Diagnostics cannot authorize sleep, even if a future collector adds more signals.
      reason: result.status === "evaluated" && result.decision.status === "hold" ? result.decision.reason : "activity-coverage-incomplete",
    };
  }

  return { sample, reset, stop: () => { reset(); dryRun.stop(); } };
}
