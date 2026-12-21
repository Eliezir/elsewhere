import type { DevPreviewCandidate, DevPreviewList } from "@vmc/shared";
import type { connectionState } from "@/lib/connection";

/** Why the scan cannot run yet. Each reason has its own empty state and fix. */
export type BlockedReason = "no-host" | "not-pc" | "approval" | "offline" | "asleep";

/**
 * Everything the running-projects panel can show. A failed scan is its own kind,
 * so it can never be drawn as "nothing running".
 */
export type ProjectsPhase =
  | { kind: "blocked"; reason: BlockedReason }
  | { kind: "checking" }
  | { kind: "scanning" }
  | { kind: "failed"; message: string }
  | { kind: "empty" }
  | { kind: "ready"; projects: DevPreviewCandidate[]; refreshing: boolean };

export interface PhaseInput {
  connection: ReturnType<typeof connectionState>;
  pc: boolean;
  /** The raw scan result, and the same result only when it belongs to the selected host. */
  data: DevPreviewList | undefined;
  scan: Extract<DevPreviewList, { status: "ready" }> | null;
  fetching: boolean;
  failed: boolean;
  pending: boolean;
}

/** Decides what the panel shows. A failure is always "failed", never "empty". */
export function projectsPhase(i: PhaseInput): ProjectsPhase {
  if (i.connection === "empty") return { kind: "blocked", reason: "no-host" };
  if (!i.pc) return { kind: "blocked", reason: "not-pc" };
  if (i.connection === "checking") return { kind: "checking" };
  if (i.connection === "approval") return { kind: "blocked", reason: "approval" };
  if (i.connection === "asleep") return { kind: "blocked", reason: "asleep" };
  if (i.connection !== "ok") return { kind: "blocked", reason: "offline" };
  if (i.scan && i.scan.candidates.length) return { kind: "ready", projects: i.scan.candidates, refreshing: i.fetching };
  if (i.fetching) return { kind: "scanning" };
  if (i.failed) return { kind: "failed", message: "The scan stopped before it finished. Check the SSH connection and try again." };
  if (i.data?.status === "unavailable") return { kind: "failed", message: i.data.message };
  if (!i.scan) return i.pending ? { kind: "scanning" } : { kind: "failed", message: "The scan result belongs to another host. Scan again." };
  return { kind: "empty" };
}
