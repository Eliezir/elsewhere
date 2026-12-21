import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PcModeSelection, PcOperatingMode } from "@vmc/shared";
import { Laptop } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/controls";
import { AutoSleepPanel, useAutoSleep } from "@/components/AutoSleep";
import { ExpandableRow, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";

const KEY = ["local-pc-operating-mode"];
const LABELS: Record<PcOperatingMode, string> = { unknown: "Unknown", work: "Work", game: "Game" };
const CHOICES = ["work", "game", "unknown"] as const;
const SAVE_FAILED = "Couldn't save this choice. The previous saved mode may still be in effect.";

function usePcMode() {
  return useQuery({ queryKey: KEY, queryFn: () => window.api.getPcModeSelection(), retry: false });
}

function savedMode(data: PcModeSelection | undefined): PcOperatingMode | null {
  return data?.status === "ready" ? (data.record?.mode ?? "unknown") : null;
}

/** Settings row: the operating mode of this Windows PC, expanding to the mode picker and automatic sleep. */
export function PcModeRow() {
  const query = usePcMode();
  const mode = query.isError ? null : savedMode(query.data);
  const auto = useAutoSleep().data;
  const sleep = !auto?.supported || auto.mode === "off" ? "Automatic sleep is off." : auto.mode === "log" ? "Automatic sleep is only logging." : `Sleeps after ${auto.idleMinutes} min idle.`;
  const description = query.isPending ? (
    <SkeletonBar width={220} height={9} className="mt-1" />
  ) : mode === null ? (
    "The saved mode couldn't be verified."
  ) : mode === "unknown" ? (
    "No mode selected. The PC stays awake."
  ) : (
    `${LABELS[mode]} mode. ${sleep}`
  );
  return (
    <ExpandableRow icon={<Laptop />} title="PC mode and sleep" description={description} actionLabel="View modes">
      <PcModePanel />
    </ExpandableRow>
  );
}

function PcModePanel() {
  const queryClient = useQueryClient();
  const query = usePcMode();
  const [choosing, setChoosing] = useState<PcOperatingMode | null>(null);
  const save = useBackgroundAction(
    async (mode: PcOperatingMode) => {
      const result = await window.api.setPcModeSelection(mode);
      if (result.status === "ready") queryClient.setQueryData(KEY, result);
      return result;
    },
    {
      toastTitle: "PC mode",
      loadingMessage: "Saving the mode on this PC…",
      resolve: (result: PcModeSelection) =>
        result.status === "ready"
          ? `Saved. ${LABELS[result.record?.mode ?? "unknown"]} mode stays selected across restarts.`
          : { state: "error", message: SAVE_FAILED },
      reject: () => SAVE_FAILED,
    },
  );
  const failedSave = save.state === "error";
  const failedRead = query.isError || query.data?.status === "unavailable" || query.data?.status === "unsupported";
  const selected = !failedSave && !failedRead && !query.isFetching ? savedMode(query.data) : null;

  const choose = (mode: PcOperatingMode) => {
    setChoosing(mode);
    void save.run(mode);
  };
  const resetAndReload = () => {
    save.reset();
    void query.refetch();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Set the mode for this Windows PC, not a remote host. Elsewhere saves your choice across restarts.
          Automatic sleep only works in Work mode. It does not start or stop WSL, or sync the Mac Gaming Mode button.
        </p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose operating mode">
          {CHOICES.map((mode) => (
            <Button
              key={mode}
              size="sm"
              variant={mode === selected ? "primary" : "outline"}
              state={choosing === mode ? save.buttonState : "idle"}
              loadingLabel="Saving…"
              successLabel="Saved"
              disabled={query.isPending || (save.busy && choosing !== mode)}
              aria-pressed={mode === selected}
              onClick={() => choose(mode)}
            >
              {LABELS[mode]}
            </Button>
          ))}
        </div>
        <div className="text-xs text-[var(--text-secondary)]" role="status">
          {query.isPending ? (
            <SkeletonBar width={180} height={9} />
          ) : failedRead && !failedSave ? (
            <p>The saved mode couldn't be verified. Select a mode to save it again.</p>
          ) : selected === "unknown" ? (
            <p>No operating mode is selected.</p>
          ) : selected !== null && save.state === "idle" ? (
            <p>Saved from your selection on this Windows PC.</p>
          ) : null}
        </div>
        <ResultLine state={save.state} message={save.message} />
        {(failedRead || failedSave) && (
          <Button size="sm" variant="outline" className="self-start" disabled={query.isFetching || save.busy} onClick={resetAndReload}>
            Reload saved mode
          </Button>
        )}
      </div>
      <AutoSleepPanel />
    </div>
  );
}
