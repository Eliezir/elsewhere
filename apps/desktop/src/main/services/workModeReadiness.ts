import type { PcModeSelection, WorkModeReadiness } from "@vmc/shared";
import { classifyWindowsInput, classifyWslListing } from "./workModeHostDiagnostic";
import { classifyWindowsPowerRequests } from "./workModePowerRequests";

interface Sources {
  platform: string;
  readModeSelection(): Promise<PcModeSelection>;
  readWindowsIdleState(seconds: number): string;
  listRunningWsl(): Promise<string>;
  readWindowsPowerRequests(): Promise<string>;
}

/** Share a single bounded native read while a check is running. Never poll or act on it. */
export function createWorkModeReadinessCheck(source: Sources): () => Promise<WorkModeReadiness> {
  let pending: Promise<WorkModeReadiness> | null = null;

  async function check(): Promise<WorkModeReadiness> {
    if (source.platform !== "win32") return { status: "unsupported" };
    const input = classifyWindowsInput(source.readWindowsIdleState);
    const [selection, listing, requests] = await Promise.allSettled([
      Promise.resolve().then(() => source.readModeSelection()),
      Promise.resolve().then(() => source.listRunningWsl()),
      Promise.resolve().then(() => source.readWindowsPowerRequests()),
    ]);
    const mode = selection.status === "fulfilled" && selection.value.status === "ready"
      ? selection.value.record?.mode ?? "unknown" : "unknown";
    const powerRequests = requests.status === "fulfilled" ? classifyWindowsPowerRequests(requests.value) : "unavailable";
    const wsl = listing.status === "fulfilled" ? classifyWslListing(listing.value) : "unavailable";
    const outcome = mode === "game" ? "game-mode"
      : input === "recent" || powerRequests === "activity-requested" ? "activity-observed" : "coverage-incomplete";
    return { status: "checked", automaticSleep: "off", input, mode, powerRequests, wsl, outcome };
  }

  return () => {
    pending ??= check().finally(() => { pending = null; });
    return pending;
  };
}
