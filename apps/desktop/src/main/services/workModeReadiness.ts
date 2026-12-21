import type { WorkModeReadiness } from "@vmc/shared";
import { readWorkModeObservation, type WorkModeObservationSources } from "./workModeObservation";

interface Sources extends WorkModeObservationSources {
  platform: string;
}

/** Share a single bounded native read while a check is running. Never poll or act on it. */
export function createWorkModeReadinessCheck(source: Sources): () => Promise<WorkModeReadiness> {
  let pending: Promise<WorkModeReadiness> | null = null;

  async function check(): Promise<WorkModeReadiness> {
    if (source.platform !== "win32") return { status: "unsupported" };
    const { mode, windowsInput: input, windowsPowerRequests: powerRequests, wslListing: wsl, blockers } =
      await readWorkModeObservation(source);
    const outcome = mode === "game" ? "game-mode"
      : input === "recent" || powerRequests === "activity-requested" ? "activity-observed" : "coverage-incomplete";
    return { status: "checked", automaticSleep: "off", input, mode, powerRequests, wsl, outcome, blockers };
  }

  return () => {
    pending ??= check().finally(() => { pending = null; });
    return pending;
  };
}
