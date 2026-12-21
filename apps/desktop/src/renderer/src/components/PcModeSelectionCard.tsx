import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PcModeSelection, PcOperatingMode, WorkModeBlocker, WorkModeReadiness } from "@vmc/shared";
import { Laptop } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/controls";
import { ExpandableRow, PanelHeading, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { useAction } from "@/lib/useAction";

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

const SAVE_FAILED = "Couldn't save this choice. The previous saved mode may still be in effect.";

function usePcMode() {
  return useQuery({ queryKey: KEY, queryFn: () => window.api.getPcModeSelection(), retry: false });
}

function savedMode(data: PcModeSelection | undefined): PcOperatingMode | null {
  return data?.status === "ready" ? (data.record?.mode ?? "unknown") : null;
}

/** Settings row: the operating mode of this Windows PC, expanding to the mode picker and sleep check. */
export function PcModeRow() {
  const query = usePcMode();
  const mode = query.isError ? null : savedMode(query.data);
  const description = query.isPending ? (
    <SkeletonBar width={220} height={9} className="mt-1" />
  ) : mode === null ? (
    "The saved mode couldn't be verified. Automatic sleep is off."
  ) : mode === "unknown" ? (
    "No mode selected. Automatic sleep is off."
  ) : (
    `${LABELS[mode]} mode on. Automatic sleep is off.`
  );
  return (
    <ExpandableRow icon={<Laptop />} title="PC mode" description={description} actionLabel="View modes">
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
  const check = useAction(() => window.api.checkWorkModeReadiness(), {
    loadingMessage: "Reading activity signals on this PC…",
    resolve: (result: WorkModeReadiness) =>
      result.status === "checked" ? undefined : { state: "error", message: "Couldn't check this PC. Automatic sleep is still off." },
    reject: () => "Couldn't check this PC. Automatic sleep is still off.",
  });

  const failedSave = save.state === "error";
  const failedRead = query.isError || query.data?.status === "unavailable" || query.data?.status === "unsupported";
  const selected = !failedSave && !failedRead && !query.isFetching ? savedMode(query.data) : null;
  const report = !check.busy && check.value?.status === "checked" ? check.value : null;

  const choose = (mode: PcOperatingMode) => {
    check.reset();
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
          This setting does not start or stop WSL, change power, or sync the Mac Gaming Mode button.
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
              disabled={query.isPending || check.busy || (save.busy && choosing !== mode)}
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
      <section className="flex flex-col gap-2 border-t border-[var(--hairline)] pt-3.5" aria-label="Automatic sleep">
        <PanelHeading>Automatic sleep is off</PanelHeading>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          This check only reads activity signals on this PC. It does not change power, start WSL, or check whether Alexa can wake the PC.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          state={check.buttonState}
          loadingLabel="Checking activity…"
          successLabel="Checked"
          disabled={save.busy}
          onClick={() => void check.run()}
        >
          Check sleep blockers
        </Button>
        <ResultLine state={check.state} message={check.message} />
        {report && (
          <div className="space-y-2 rounded-[10px] bg-[var(--inset)] px-3 py-2.5 text-xs leading-relaxed" aria-live="polite">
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
          </div>
        )}
      </section>
    </div>
  );
}
