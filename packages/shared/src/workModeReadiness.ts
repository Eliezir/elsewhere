export type WorkModeBlocker =
  | "game-mode"
  | "mode-unverified"
  | "mode-changed"
  | "windows-input-recent"
  | "windows-power-request"
  | "snapshot-stale"
  | "windows-workload-unverified"
  | "wsl-workload-unverified";

/** One Windows-local, read-only sample. This report can never grant sleep. */
export type WorkModeReadiness =
  | { status: "unsupported" | "unavailable" }
  | {
    status: "checked";
    automaticSleep: "off";
    mode: "work" | "game" | "unknown";
    input: "recent" | "idle-or-locked" | "unknown";
    powerRequests: "activity-requested" | "no-requests-reported" | "unavailable";
    wsl: "empty-response" | "reported-entries" | "unavailable";
    outcome: "game-mode" | "activity-observed" | "coverage-incomplete";
    blockers: readonly WorkModeBlocker[];
  };
