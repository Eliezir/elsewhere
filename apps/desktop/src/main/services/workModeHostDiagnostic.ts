import { createWorkModeIdleDryRun, type WorkModeIdleObservation } from "@vmc/shared";

const RECENT_INPUT_SECONDS = 60;
const MODES = ["work", "game", "transitioning", "unknown"] as const;
type RecordedMode = typeof MODES[number];
type ModeRecord = RecordedMode | "missing" | "invalid" | "unavailable";
type WindowsInput = "recent" | "idle-or-locked" | "unknown";
type WslListing = "empty-response" | "reported-entries" | "unavailable";

interface Sources {
  platform: string;
  nowMs(): number;
  readModeRecord(): Promise<string | null>;
  readWindowsIdleState(thresholdSeconds: number): string;
  listRunningWsl(): Promise<string>;
}

export type WorkModeHostReport =
  | { status: "unsupported" }
  | {
      status: "diagnostic";
      modeRecord: ModeRecord;
      windowsInput: WindowsInput;
      wslListing: WslListing;
      holdReason: "game-mode" | "work-mode-unverified" | "diagnostic-unavailable";
    };

export function parseModeRecord(text: string | null): ModeRecord {
  if (text === null) return "missing";
  if (text.length > 1024) return "invalid";
  try {
    const record: unknown = JSON.parse(text);
    if (typeof record !== "object" || record === null || !("version" in record) || record.version !== 1 || !("mode" in record)) return "invalid";
    return MODES.find((mode) => mode === record.mode) ?? "invalid";
  } catch {
    return "invalid";
  }
}

/** Reads one Windows-local diagnostic; incomplete native coverage cannot establish idle. */
export async function inspectWorkModeHost(source: Sources): Promise<WorkModeHostReport> {
  if (source.platform !== "win32") return { status: "unsupported" };

  const windowsAt = source.nowMs();
  let windowsInput: WindowsInput = "unknown";
  try {
    const state = source.readWindowsIdleState(RECENT_INPUT_SECONDS);
    if (state === "active") windowsInput = "recent";
    else if (state === "idle" || state === "locked") windowsInput = "idle-or-locked";
  } catch {
    // An inaccessible interactive session is not idle.
  }

  const [record, listing] = await Promise.allSettled([
    Promise.resolve().then(() => source.readModeRecord()),
    Promise.resolve().then(() => source.listRunningWsl()),
  ]);
  const modeRecord: ModeRecord = record.status === "fulfilled" ? parseModeRecord(record.value) : "unavailable";
  const wslListing: WslListing = listing.status === "fulfilled"
    ? listing.value.replace(/\0/g, "").trim() ? "reported-entries" : "empty-response"
    : "unavailable";
  const now = source.nowMs();
  const readout: Omit<WorkModeIdleObservation, "nowMs"> = {
    epoch: "single-local-diagnostic",
    // An old Game record can veto. A stored Work preference isn't authority to arm.
    mode: { value: modeRecord === "game" ? "game" : "unknown", sampledAtMs: now, sinceMs: null },
    windows: { value: windowsInput === "recent" ? "busy" : "unknown", sampledAtMs: windowsAt, sinceMs: null },
    // Listing distros checks inventory only. It neither proves nor denies jobs.
    wsl: { value: "unknown", sampledAtMs: now, sinceMs: null },
  };
  const runner = createWorkModeIdleDryRun({ nowMs: source.nowMs, collect: async () => readout });
  const result = await runner.sample();
  const reason = result.status === "evaluated" && result.decision.status === "hold" ? result.decision.reason : null;
  return {
    status: "diagnostic",
    modeRecord,
    windowsInput,
    wslListing,
    holdReason: reason === "game-mode" || reason === "work-mode-unverified" ? reason : "diagnostic-unavailable",
  };
}
