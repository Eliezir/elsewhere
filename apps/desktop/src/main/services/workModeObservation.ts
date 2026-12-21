import { WORK_MODE_MAX_SAMPLE_AGE_MS, type PcModeSelection, type PcModeSelectionRecord, type WorkModeBlocker } from "@vmc/shared";
import { classifyWindowsInput, classifyWslListing } from "./workModeHostDiagnostic";
import { classifyWindowsPowerRequests } from "./workModePowerRequests";

export interface WorkModeObservationSources {
  nowMs(): number;
  readModeSelection(): Promise<PcModeSelection>;
  readWindowsIdleState(threshold: number): string;
  listRunningWsl(): Promise<string>;
  readWindowsPowerRequests(): Promise<string>;
}

function key(record: PcModeSelectionRecord): string {
  return record.mode + ":" + record.selectedAtMs;
}

async function readMode(sources: WorkModeObservationSources) {
  const sampledAtMs = sources.nowMs();
  try {
    const selection = await sources.readModeSelection();
    return { record: selection.status === "ready" ? selection.record : null, sampledAtMs };
  } catch {
    return { record: null, sampledAtMs };
  }
}

async function readOutput(sources: WorkModeObservationSources, read: () => Promise<string>) {
  // Native output may reflect any instant during the read. Do not date it at completion.
  const sampledAtMs = sources.nowMs();
  try {
    return { output: await read(), sampledAtMs };
  } catch {
    return { output: null, sampledAtMs };
  }
}

function current(at: number, now: number): boolean {
  return Number.isSafeInteger(at) && Number.isSafeInteger(now) && at >= 0 &&
    at <= now && now - at <= WORK_MODE_MAX_SAMPLE_AGE_MS;
}

/** Native sources can veto sleep. None provides continuous Windows or WSL workload coverage. */
export async function readWorkModeObservation(sources: WorkModeObservationSources) {
  const startMode = await readMode(sources);
  const inputAtMs = sources.nowMs();
  const input = classifyWindowsInput(sources.readWindowsIdleState);
  const [requests, listing] = await Promise.all([
    readOutput(sources, sources.readWindowsPowerRequests),
    readOutput(sources, sources.listRunningWsl),
  ]);
  const endMode = await readMode(sources);
  const completed = sources.nowMs();

  const modeFresh = current(startMode.sampledAtMs, completed) && current(endMode.sampledAtMs, completed) &&
    startMode.sampledAtMs <= inputAtMs && inputAtMs <= endMode.sampledAtMs;
  const inputFresh = current(inputAtMs, completed);
  const powerFresh = current(requests.sampledAtMs, completed);
  const wslFresh = current(listing.sampledAtMs, completed);
  const differentMode = startMode.record !== null && endMode.record !== null &&
    key(startMode.record) !== key(endMode.record);
  const stableMode = modeFresh && !differentMode && startMode.record !== null ? endMode.record : null;
  // A fresh Game reading is always a veto, including when a collection straddles a mode change.
  const mode = current(endMode.sampledAtMs, completed) && endMode.record?.mode === "game"
    ? "game" : stableMode?.mode ?? "unknown";
  const windowsInput = inputFresh ? input : "unknown";
  const windowsPowerRequests = powerFresh && requests.output !== null
    ? classifyWindowsPowerRequests(requests.output) : "unavailable";
  const wslListing = wslFresh && listing.output !== null ? classifyWslListing(listing.output) : "unavailable";
  const blockers: WorkModeBlocker[] = [];
  if (mode === "game") blockers.push("game-mode");
  if (mode === "unknown" && !differentMode) blockers.push("mode-unverified");
  if (differentMode) blockers.push("mode-changed");
  if (windowsInput === "recent") blockers.push("windows-input-recent");
  if (windowsPowerRequests === "activity-requested") blockers.push("windows-power-request");
  if (!modeFresh || !inputFresh || !powerFresh || !wslFresh) blockers.push("snapshot-stale");
  blockers.push("windows-workload-unverified", "wsl-workload-unverified");

  return {
    mode, windowsInput, windowsPowerRequests, wslListing, blockers,
    stableModeKey: stableMode ? key(stableMode) : null,
    modeAtMs: endMode.sampledAtMs,
    windowsAtMs: windowsInput === "recent" ? inputAtMs : requests.sampledAtMs,
  };
}
