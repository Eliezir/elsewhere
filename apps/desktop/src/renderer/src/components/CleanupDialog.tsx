import { Dialog } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle } from "lucide-react";
import { Checkbox, ResultLine, SkeletonBar, useAction } from "@/components/ui";
import { ROW_CLASS, StaggerItem, useFirstLoad } from "@/components/projects/motion";
import { useMotionPreset } from "@/lib/motion";
import { splitLines, useSettings } from "@/lib/settings";
import { Button, ToggleRow } from "@/components/controls";
import { Pill } from "@/components/Tile";
import { ProjectIcon } from "@/components/ProjectIcon";
import type { ProjectIcons } from "@vmc/shared";
import type { Worktree } from "@/data/types";
import { buildDeleteRequest } from "@/lib/delete";
import { formatBytes } from "@/lib/format";
import type { StaleInfo } from "@/lib/stale";

export interface StaleEntry {
  tree: Worktree;
  info: StaleInfo;
}

type RowState = { status: "running" } | { status: "done" } | { status: "skipped"; reason: string };

interface CleanupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly StaleEntry[];
  sizes: Record<string, number | null>;
  icons: ProjectIcons;
  vmReachable: boolean;
  onChanged: () => void;
}

export function CleanupDialog({ open, onOpenChange, entries, sizes, icons, vmReachable, onChanged }: CleanupDialogProps) {
  const queryClient = useQueryClient();
  const [settings] = useSettings();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [deleteBranches, setDeleteBranches] = useState(false);
  const [deleteSessions, setDeleteSessions] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [summary, setSummary] = useState<string | null>(null);

  const target = { host: settings.host.trim(), user: settings.user.trim() };
  const pruneInput = { repos: splitLines(settings.macRepos), vm: vmReachable ? { target, repos: splitLines(settings.vmRepos) } : null };
  const preview = useQuery({
    queryKey: ["prune-preview", pruneInput.repos, pruneInput.vm?.repos ?? null, vmReachable],
    queryFn: () => window.api.previewPrune(pruneInput),
    enabled: open,
    staleTime: 0,
    retry: false,
  });
  const leftovers = (preview.data?.entries ?? []).filter((entry) => entry.items.length > 0);
  const leftoverCount = leftovers.reduce((total, entry) => total + entry.items.length, 0);

  const blockedReason = (entry: StaleEntry): string | null => {
    if (entry.tree.modified > 0) return `${entry.tree.modified} uncommitted ${entry.tree.modified === 1 ? "change" : "changes"}. Open it to decide.`;
    if (entry.tree.location === "vm" && !vmReachable) return "The VM isn't reachable.";
    return null;
  };

  const sorted = [...entries].sort((a, b) => (sizes[b.tree.id] ?? 0) - (sizes[a.tree.id] ?? 0) || a.tree.lastActive - b.tree.lastActive);
  const selectable = sorted.filter((entry) => blockedReason(entry) === null);
  const chosen = sorted.filter((entry) => selected.has(entry.tree.id));
  const chosenBytes = chosen.reduce((total, entry) => total + (sizes[entry.tree.id] ?? 0), 0);

  const toggle = (id: string, checked: boolean) => {
    setConfirming(false);
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const selectAll = () => {
    setConfirming(false);
    setSelected(selected.size === selectable.length ? new Set() : new Set(selectable.map((entry) => entry.tree.id)));
  };

  const prune = useAction(
    async () => {
      const result = await window.api.runPrune(pruneInput);
      await preview.refetch();
      onChanged();
      return result;
    },
    { loadingMessage: "Pruning leftover records…", resolve: (result) => (result.error ? { state: "error", message: result.error } : "Leftover records pruned.") },
  );
  const first = useFirstLoad(open);
  const preset = useMotionPreset();

  const runDelete = async () => {
    setConfirming(false);
    setRunning(true);
    setSummary(null);
    setStates({});
    let deleted = 0;
    let skipped = 0;
    for (const entry of chosen) {
      setStates((previous) => ({ ...previous, [entry.tree.id]: { status: "running" } }));
      const request = buildDeleteRequest(entry.tree, target, { force: false, deleteBranch: deleteBranches, deleteSessions });
      if (!request) {
        skipped += 1;
        setStates((previous) => ({ ...previous, [entry.tree.id]: { status: "skipped", reason: "Unsafe path or branch name." } }));
        continue;
      }
      try {
        const result = await window.api.deleteWorktree(request);
        if (result.ok) {
          deleted += 1;
          setStates((previous) => ({ ...previous, [entry.tree.id]: { status: "done" } }));
        } else {
          skipped += 1;
          setStates((previous) => ({ ...previous, [entry.tree.id]: { status: "skipped", reason: result.error ?? "Skipped." } }));
        }
      } catch {
        skipped += 1;
        setStates((previous) => ({ ...previous, [entry.tree.id]: { status: "skipped", reason: "The delete couldn't start." } }));
      }
    }
    setSummary(`Deleted ${deleted} ${deleted === 1 ? "worktree" : "worktrees"}${skipped > 0 ? `, skipped ${skipped}` : ""}.`);
    setSelected(new Set());
    setRunning(false);
    onChanged();
    void queryClient.invalidateQueries({ queryKey: ["worktree-sizes"] });
  };

  const summaryState = summary === null ? "idle" : Object.values(states).some((state) => state.status === "skipped") ? "warning" : "success";

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal keepMounted>
            <Dialog.Backdrop
              className="fixed inset-0 z-40 bg-[#0b2b2466]"
              render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: preset.standard }} exit={{ opacity: 0, transition: preset.fast }} />}
            />
            <Dialog.Popup
              className="fixed inset-0 z-50 m-auto flex h-fit max-h-[84vh] w-[760px] max-w-[94vw] flex-col rounded-[20px] border border-[var(--hairline)] bg-[var(--color-background)] p-6 text-[var(--text-primary)] shadow-[0_30px_70px_-30px_#10392f99] outline-none"
              render={<motion.div {...preset.panelEnter} />}
            >
              <div className="mb-1 flex items-center justify-between gap-3">
                <Dialog.Title className="font-normal text-[var(--forest)]" style={{ font: "20px/1.2 Caprasimo, Georgia, serif" }}>Clean up worktrees</Dialog.Title>
                <Dialog.Close
                  disabled={running}
                  className="ui-pressable no-drag rounded-full border border-[var(--hairline)] bg-[var(--glass-strong)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--state-subtle-hover)] disabled:opacity-50"
                >
                  Close
                </Dialog.Close>
              </div>
              <Dialog.Description className="mb-4 text-[13px] text-[var(--text-secondary)]">
                {entries.length === 0 ? "Nothing looks stale right now." : `${entries.length} ${entries.length === 1 ? "worktree looks" : "worktrees look"} stale. Pick the ones to delete. Worktrees with uncommitted changes are never deleted from here.`}
              </Dialog.Description>

              <div className="mb-3 flex items-center justify-between gap-3 rounded-[14px] bg-[var(--inset)] px-4 py-2.5">
                {preview.isPending ? (
                  <SkeletonBar width="55%" height={10} />
                ) : (
                  <span className="text-xs text-[var(--text-secondary)]">
                    {leftoverCount > 0 ? `${leftoverCount} leftover ${leftoverCount === 1 ? "record" : "records"} of worktrees whose folders are gone (${leftovers.map((entry) => `${entry.repo} on the ${entry.location === "vm" ? "VM" : "Mac"}`).join(", ")}).` : "No leftover records to prune."}
                  </span>
                )}
                {(leftoverCount > 0 || prune.state !== "idle") && (
                  <Button size="sm" variant="outline" state={prune.buttonState} loadingLabel="Pruning…" successLabel="Pruned" disabled={leftoverCount === 0 && prune.state !== "loading"} onClick={() => void prune.run()}>
                    Prune
                  </Button>
                )}
              </div>
              <ResultLine className="mb-2 empty:hidden" state={prune.state === "loading" ? "idle" : prune.state} message={prune.message} />

              <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                {sorted.map((entry, index) => {
                  const blocked = blockedReason(entry);
                  const state = states[entry.tree.id];
                  const size = sizes[entry.tree.id];
                  return (
                    <StaggerItem key={entry.tree.id} index={index} first={first}>
                      <div className={`${ROW_CLASS} flex items-center gap-3 px-3.5 py-2 ${blocked ? "opacity-60" : ""}`}>
                        <Checkbox
                          className="min-w-0 flex-1"
                          checked={selected.has(entry.tree.id)}
                          onCheckedChange={(checked) => toggle(entry.tree.id, checked)}
                          disabled={blocked !== null || running}
                          label={
                            <span className="flex min-w-0 items-center gap-2">
                              <ProjectIcon repo={entry.tree.repo} icon={icons[entry.tree.repo]?.icon} size="sm" />
                              <span className="truncate font-medium">{entry.tree.name}</span>
                              <Pill tone={entry.tree.location === "vm" ? "ok" : "neutral"}>{entry.tree.location === "vm" ? "VM" : "Mac"}</Pill>
                            </span>
                          }
                          hint={<span className="block truncate">{blocked ?? entry.info.reasons.join(" · ")}</span>}
                        />
                        <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-[var(--text-secondary)]">
                          {state?.status === "running" && <LoaderCircle size={13} aria-hidden className="animate-spin" />}
                          {state?.status === "running" ? "Deleting…" : state?.status === "done" ? <Pill tone="ok">Deleted</Pill> : state?.status === "skipped" ? <Pill tone="warn">Skipped</Pill> : typeof size === "number" ? formatBytes(size) : <SkeletonBar width={44} height={10} />}
                        </span>
                        {state?.status === "skipped" && <span className="max-w-[160px] truncate text-[11px] text-[var(--status-warning-text)]" title={state.reason}>{state.reason}</span>}
                      </div>
                    </StaggerItem>
                  );
                })}
              </ul>

              {entries.length > 0 && (
                <div className="mt-3 border-t border-[var(--hairline)] pt-3">
                  <div className="grid grid-cols-2 gap-x-6">
                    <ToggleRow label="Also delete merged branches" hint="Only branches that are fully merged." checked={deleteBranches} onChange={setDeleteBranches} disabled={running} />
                    <ToggleRow label="Also delete Claude sessions" hint="Their transcripts. This can't be undone." checked={deleteSessions} onChange={setDeleteSessions} disabled={running} />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 text-xs text-[var(--text-secondary)]">
                      {summary ? <ResultLine state={summaryState} message={summary} /> : running ? <ResultLine state="loading" message="Deleting the selected worktrees one at a time…" /> : chosen.length > 0 ? `${chosen.length} selected · about ${formatBytes(chosenBytes)}` : "Nothing selected"}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="outline" onClick={selectAll} disabled={running || selectable.length === 0}>
                        {selected.size === selectable.length && selectable.length > 0 ? "Clear selection" : `Select all (${selectable.length})`}
                      </Button>
                      {confirming ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
                            Cancel
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => void runDelete()}>
                            {`Yes, delete ${chosen.length}`}
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="danger" state={running ? "loading" : "idle"} loadingLabel="Deleting…" disabled={chosen.length === 0 && !running} onClick={() => setConfirming(true)}>
                          {`Delete ${chosen.length > 0 ? chosen.length : ""} selected`}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </Dialog.Popup>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
