import { createWorkModeIdleDryRun, type WorkModeIdleObservation } from "@vmc/shared";

const RECENT_INPUT_SECONDS = 60;
const MODES = ["work", "game", "transitioning", "unknown"] as const;
type RecordedMode = typeof MODES[number];
type ModeRecord = RecordedMode | "missing" | "invalid" | "unavailable";
export type WindowsInput = "recent" | "idle-or-locked" | "unknown";
export type WslListing = "empty-response" | "reported-entries" | "unavailable";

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

export function classifyWindowsInput(readIdleState: (thresholdSeconds: number) => string): WindowsInput {
  try {
    const state = readIdleState(RECENT_INPUT_SECONDS);
    if (state === "active") return "recent";
    if (state === "idle" || state === "locked") return "idle-or-locked";
  } catch {
    // An inaccessible interactive session is not idle.
  }
  return "unknown";
}

export function classifyWslListing(stdout: string): WslListing {
  return stdout.replace(/\0/g, "").trim() ? "reported-entries" : "empty-response";
}

/** Reads one Windows-local diagnostic; incomplete native coverage cannot establish idle. */
export async function inspectWorkModeHost(source: Sources): Promise<WorkModeHostReport> {
  if (source.platform !== "win32") return { status: "unsupported" };

  const windowsAt = source.nowMs();
  const windowsInput = classifyWindowsInput(source.readWindowsIdleState);

  const [record, listing] = await Promise.allSettled([
    Promise.resolve().then(() => source.readModeRecord()),
    Promise.resolve().then(() => source.listRunningWsl()),
  ]);
  const modeRecord: ModeRecord = record.status === "fulfilled" ? parseModeRecord(record.value) : "unavailable";
  const wslListing: WslListing = listing.status === "fulfilled"
    ? classifyWslListing(listing.value)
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
