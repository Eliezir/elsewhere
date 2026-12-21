import { createContext, useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DevPreviewCandidate } from "@vmc/shared";
import { useLinkStatus } from "@/data/hooks";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionState, lastReading, profileKey } from "@/lib/connection";
import { useSettings } from "@/lib/settings";
import { previewFor } from "@/lib/preview";

/** Why the scan cannot run yet. Each reason has its own empty state and fix. */
export type BlockedReason = "no-host" | "not-pc" | "approval" | "offline";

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

export interface ProjectsModel {
  phase: ProjectsPhase;
  hostName: string;
  /** "Last scan Dec 21, 9:48 AM", or the result of the last open. */
  footnote: string;
  opening: number | null;
  canScan: boolean;
  scanning: boolean;
  rescan(): void;
  open(candidate: DevPreviewCandidate): void;
  openSettings(): void;
}

/** Data seam: the dev-only variant lab provides a simulated model here. */
export const ProjectsModelOverride = createContext<ProjectsModel | null>(null);

export function useProjectsModel(openSettings: () => void): ProjectsModel {
  const override = useContext(ProjectsModelOverride);
  const live = useLiveProjectsModel(openSettings, override === null);
  return override ?? live;
}

function useLiveProjectsModel(openSettings: () => void, enabled: boolean): ProjectsModel {
  const [settings] = useSettings();
  const host = activeOf(settings);
  const target = { host: host.host.trim(), user: host.user.trim() };
  const state = connectionState(host, useLinkStatus());
  const pc = hostKind(host) === "pc";
  const available = enabled && pc && state === "ok";
  const key = profileKey(host);
  const [opening, setOpening] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const query = useQuery({
    queryKey: ["electron-projects", key],
    enabled: available,
    queryFn: async ({ signal }) => {
      const result = await window.api.scanDevPreviews();
      const scan = previewFor(result, target);
      if (!signal.aborted && scan) {
        // Only share the count with the tray. Paths and Git refs stay in memory.
        try { localStorage.setItem("elsewhere:previews", JSON.stringify({ key, count: scan.candidates.length, at: Date.now() })); } catch { /* Optional. */ }
      }
      return result;
    },
    staleTime: 30_000, retry: false, refetchInterval: 60_000,
  });
  const scan = available && !query.isError ? previewFor(query.data, target) : null;

  const phase: ProjectsPhase = state === "empty" ? { kind: "blocked", reason: "no-host" }
    : !pc ? { kind: "blocked", reason: "not-pc" }
    : state === "checking" ? { kind: "checking" }
    : state === "approval" ? { kind: "blocked", reason: "approval" }
    : state !== "ok" ? { kind: "blocked", reason: "offline" }
    : scan && scan.candidates.length ? { kind: "ready", projects: scan.candidates, refreshing: query.isFetching }
    : query.isFetching ? { kind: "scanning" }
    : query.isError ? { kind: "failed", message: "The scan stopped before it finished. Check the SSH connection and try again." }
    : query.data?.status === "unavailable" ? { kind: "failed", message: query.data.message }
    : !scan ? (query.isPending ? { kind: "scanning" } : { kind: "failed", message: "The scan result belongs to another host. Scan again." })
    : { kind: "empty" };

  async function open(candidate: DevPreviewCandidate) {
    if (!scan || opening !== null) return;
    setOpening(candidate.port);
    setMessage("");
    const result = await window.api.openDevPreview({ target: scan.target, candidate })
      .catch(() => ({ status: "unavailable" as const, message: "The preview could not open." }));
    setMessage(result.status === "opened" ? "Preview opened on port " + candidate.port + "." : result.message);
    setOpening(null);
  }

  return {
    phase,
    hostName: host.name.trim() || "your PC",
    footnote: message || (scan ? "Last scan " + lastReading(query.dataUpdatedAt) : ""),
    opening,
    canScan: available && !query.isFetching && opening === null,
    scanning: query.isFetching,
    rescan: () => { setMessage(""); void query.refetch(); },
    open: (candidate) => void open(candidate),
    openSettings,
  };
}
