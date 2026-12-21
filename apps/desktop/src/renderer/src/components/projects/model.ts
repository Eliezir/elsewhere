import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DevPreviewCandidate } from "@vmc/shared";
import { projectsPhase, type ProjectsPhase } from "./phase";

export type { BlockedReason, ProjectsPhase } from "./phase";
import { useLinkStatus } from "@/data/hooks";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionState, lastReading, profileKey } from "@/lib/connection";
import { useSettings } from "@/lib/settings";
import { previewFor } from "@/lib/preview";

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

export function useProjectsModel(openSettings: () => void): ProjectsModel {
  const [settings] = useSettings();
  const host = activeOf(settings);
  const target = { host: host.host.trim(), user: host.user.trim() };
  const state = connectionState(host, useLinkStatus());
  const pc = hostKind(host) === "pc";
  const available = pc && state === "ok";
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

  const phase = projectsPhase({
    connection: state, pc, data: available ? query.data : undefined, scan,
    fetching: query.isFetching, failed: query.isError, pending: query.isPending,
  });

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
