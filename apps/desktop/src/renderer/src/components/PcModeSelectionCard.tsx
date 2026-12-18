import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PcModeSelection, PcOperatingMode } from "@vmc/shared";
import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-operating-mode"];
const LABELS: Record<PcOperatingMode, string> = { unknown: "Unknown", work: "Work", game: "Game" };
const CHOICES = ["work", "game", "unknown"] as const;

export function PcModeSelectionCard({ index }: { index: number }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getPcModeSelection(), retry: false });
  const update = useMutation({
    mutationFn: (mode: PcOperatingMode) => window.api.setPcModeSelection(mode),
    onSuccess: (result: PcModeSelection) => {
      if (result.status === "ready") queryClient.setQueryData(KEY, result);
    },
  });

  const state = query.data;
  const selected = !query.isFetching && !query.isError && !update.isPending && !update.isError && update.data?.status !== "unavailable" && state?.status === "ready" ? state.record?.mode ?? "unknown" : null;
  const failedSave = update.isError || update.data?.status === "unavailable";
  const failedRead = query.isError || state?.status === "unavailable" || state?.status === "unsupported";
  const resetAndReload = () => {
    update.reset();
    void query.refetch();
  };

  return (
    <Tile className="col-span-6" index={index} title="Operating mode on this Windows PC"
      action={<Pill>{update.isPending ? "Saving…" : selected === null ? "Unverified" : LABELS[selected]}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Set the mode for this Windows PC, not a remote host. Elsewhere saves your choice across restarts.
        This setting does not start or stop WSL, change power, or sync the Mac Gaming Mode button.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Choose operating mode">
        {CHOICES.map((mode) => (
          <Button key={mode} disabled={update.isPending || query.isFetching}
            aria-pressed={mode === selected} onClick={() => update.mutate(mode)}>{LABELS[mode]}</Button>
        ))}
      </div>
      <div className="mt-3 space-y-1 text-xs" role="status">
        {query.isPending && <p>Reading local setting…</p>}
        {failedSave && <p>Couldn't save this choice. The previous saved mode may still be in effect.</p>}
        {failedRead && !failedSave && <p>The saved mode couldn't be verified. Select a mode to save it again.</p>}
        {selected === "unknown" && <p>No operating mode is selected.</p>}
        {selected !== null && selected !== "unknown" && <p>Saved from your selection on this Windows PC.</p>}
      </div>
      {(failedRead || failedSave) && <Button className="mt-2 self-start" disabled={query.isFetching || update.isPending}
        onClick={resetAndReload}>Reload saved mode</Button>}
    </Tile>
  );
}
