import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PcModeSelection, PcOperatingMode, WorkModeBlocker } from "@vmc/shared";
import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-operating-mode"];
const LABELS: Record<PcOperatingMode, string> = { unknown: "Unknown", work: "Work", game: "Game" };
const CHOICES = ["work", "game", "unknown"] as const;
const SLEEP_OUTCOMES = {
  "game-mode": "Game Mode keeps this PC awake.",
  "activity-observed": "Windows reported activity. Keep this PC awake.",
  "coverage-incomplete": "Not enough information to say this PC is idle. Keep it awake.",
} as const;
const BLOCKERS: Record<WorkModeBlocker, string> = {
  "game-mode": "Game Mode is selected.",
  "mode-unverified": "No current Work Mode selection could be verified.",
  "mode-changed": "The operating mode changed during this check. Run it again for the new mode.",
  "windows-input-recent": "Windows reported recent input in this session.",
  "windows-power-request": "Windows reported an active request to stay awake.",
  "snapshot-stale": "Part of this check took too long and could not be used.",
  "windows-workload-unverified": "Background Windows work cannot be ruled out.",
  "wsl-workload-unverified": "The WSL list cannot tell whether a detached Linux job is still running.",
};
const INPUT = { recent: "Recent input", "idle-or-locked": "Idle or locked", unknown: "Unavailable" } as const;
const REQUESTS = { "activity-requested": "An app requested to stay awake", "no-requests-reported": "None reported", unavailable: "Unavailable. Windows usually shares this only with administrators" } as const;
const WSL = { "empty-response": "No running distributions reported", "reported-entries": "Running distributions reported", unavailable: "Unavailable. Windows usually shares this only with administrators" } as const;

export function PcModeSelectionCard({ index }: { index: number }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getPcModeSelection(), retry: false });
  const update = useMutation({
    mutationFn: (mode: PcOperatingMode) => window.api.setPcModeSelection(mode),
    onSuccess: (result: PcModeSelection) => {
      if (result.status === "ready") queryClient.setQueryData(KEY, result);
    },
  });

  const readiness = useMutation({ mutationFn: () => window.api.checkWorkModeReadiness() });
  const report = readiness.data?.status === "checked" ? readiness.data : null;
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
          <Button key={mode} disabled={update.isPending || query.isFetching || readiness.isPending}
            aria-pressed={mode === selected} onClick={() => { readiness.reset(); update.mutate(mode); }}>{LABELS[mode]}</Button>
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
      <section className="mt-4 space-y-2 border-t border-[var(--line)] pt-3" aria-label="Automatic sleep">
        <p className="text-xs font-semibold">Automatic sleep is off</p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          This check only reads activity signals on this PC. It does not change power, start WSL, or check whether Alexa can wake the PC.
        </p>
        <Button disabled={readiness.isPending || update.isPending} onClick={() => readiness.mutate()}>
          {readiness.isPending ? "Checking activity…" : "Check sleep blockers"}
        </Button>
        <div aria-live="polite" className="space-y-2 text-xs leading-relaxed">
          {(readiness.isError || (readiness.data && !report)) && <p>Couldn't check this PC. Automatic sleep is still off.</p>}
          {report && !readiness.isPending && <>
            <p className="font-semibold">{SLEEP_OUTCOMES[report.outcome]}</p>
            <dl className="space-y-1 text-[var(--text-secondary)]">
              <div><dt className="inline font-semibold">Mode at check: </dt><dd className="inline">{LABELS[report.mode]}</dd></div>
              <div><dt className="inline font-semibold">Windows input: </dt><dd className="inline">{INPUT[report.input]}</dd></div>
              <div><dt className="inline font-semibold">Windows power requests: </dt><dd className="inline">{REQUESTS[report.powerRequests]}</dd></div>
              <div><dt className="inline font-semibold">WSL inventory: </dt><dd className="inline">{WSL[report.wsl]}</dd></div>
            </dl>
            <ul className="list-disc space-y-1 ps-4 text-[var(--text-secondary)]" aria-label="Reasons to keep this PC awake">
              {report.blockers.map((blocker) => <li key={blocker}>{BLOCKERS[blocker]}</li>)}
            </ul>
          </>}
        </div>
      </section>
    </Tile>
  );
}
