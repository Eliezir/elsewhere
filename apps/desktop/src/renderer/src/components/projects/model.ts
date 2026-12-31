import { useQuery } from "@tanstack/react-query";
import type { DevPreviewCandidate, DevPreviewOpen } from "@vmc/shared";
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
  /** "Dec 21, 9:48 AM" for the last scan of the selected host, or null before one finished. */
  lastScan: string | null;
  canScan: boolean;
  scanning: boolean;
  /** Scan again. Resolves with the number of renderers found; throws with a readable message. */
  rescan(): Promise<number>;
  /** Open one renderer in its own Mac window. Resolves once the window is open (or with the reason it is not). */
  openPreview(candidate: DevPreviewCandidate): Promise<DevPreviewOpen>;
  openSettings(): void;
}

export function useProjectsModel(openSettings: () => void): ProjectsModel {
  const [settings] = useSettings();
  const host = activeOf(settings);
  const target = { host: host.host.trim(), user: host.user.trim() };
  const state = connectionState(host, useLinkStatus());
  const pc = hostKind(host) === "pc";
  const available = settings.features.devPreview && pc && state === "ok";
  const key = profileKey(host);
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

  async function rescan(): Promise<number> {
    const result = await query.refetch();
    if (result.isError) throw new Error("The scan stopped before it finished. Check the SSH connection and try again.");
    if (result.data?.status === "unavailable") throw new Error(result.data.message);
    const fresh = previewFor(result.data, target);
    if (!fresh) throw new Error("The scan result belongs to another host. Scan again.");
    return fresh.candidates.length;
  }

  async function openPreview(candidate: DevPreviewCandidate): Promise<DevPreviewOpen> {
    if (!scan) return { status: "unavailable", message: "Scan WSL again before opening a preview." };
    return window.api.openDevPreview({ target: scan.target, candidate })
      .catch((error: unknown) => ({ status: "unavailable" as const, message: error instanceof Error && error.message ? error.message : "The preview could not open." }));
  }

  return {
    phase,
    hostName: host.name.trim() || "your PC",
    lastScan: scan ? lastReading(query.dataUpdatedAt) : null,
    canScan: available,
    scanning: query.isFetching,
    rescan,
    openPreview,
    openSettings,
  };
}
