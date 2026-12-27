import { useQuery } from "@tanstack/react-query";
import type { SpaceItem, SpaceNote, SpaceProject, SpaceTarget } from "@vmc/shared";
import { FolderSearch } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ClaudeMark } from "@/components/ClaudeMark";
import { Button, Segmented, TextField } from "@/components/controls";
import { ROW_CLASS, StaggerItem, useFirstLoad } from "@/components/projects/motion";
import { Checkbox, ResultLine, Section, SkeletonGroup, SkeletonRow, useAction, useToast } from "@/components/ui";
import { Collapse } from "@/components/ui/Collapse";
import { formatBytes } from "@/lib/format";
import { cleanMessage, clearableBytes, lastUsed, projectsFor, recommended } from "@/lib/space";
import { cn } from "@/lib/utils";

const SHOWN = 8;
const IDLE = [
  { value: "0", label: "All" },
  { value: "30", label: "1 month" },
  { value: "90", label: "3 months" },
] as const;

function Size({ bytes }: { bytes: number | null }) {
  return <span className="rounded-md bg-[var(--status-positive-fill)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--accent)]">{bytes === null ? "Not measured" : formatBytes(bytes)}</span>;
}

function Note({ note }: { note: SpaceNote | undefined }) {
  if (!note) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      <ClaudeMark size={11} className="mt-[4px]" />
      <span className="min-w-0"><span className="sr-only">Claude: </span>{note.text}</span>
    </p>
  );
}

function Group({ title, hint, action, children }: { title: string; hint: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold">{title}</h4>
          <p className="text-xs text-[var(--text-secondary)]">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Deleting a whole project: what goes with it, then its name typed out. */
function RemovePanel({ project, busy, onCancel, onRemove }: { project: SpaceProject; busy: boolean; onCancel: () => void; onRemove: () => void }) {
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === project.name;
  return (
    <form
      aria-label={`Remove ${project.name}`}
      className="mt-2 flex flex-col gap-3 rounded-[12px] bg-[var(--inset)] p-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (matches && !busy) onRemove();
      }}
    >
      <p className="text-xs leading-relaxed">
        {`This permanently deletes ${project.path}${project.bytes === null ? "" : ` (${formatBytes(project.bytes)})`}. `}
        {project.linked ? `It's a worktree with no uncommitted changes${project.branch ? `, and the branch ${project.branch} stays in the main checkout` : ""}.` : "Elsewhere first checks with its remote that every commit is there."}
      </p>
      {project.extraCount > 0 && (
        <div className="text-xs leading-relaxed">
          <p className="font-semibold text-[var(--status-warning-text)]">{`${project.extraCount === 1 ? "1 item isn't" : `${project.extraCount} items aren't`} in git and can't be restored:`}</p>
          <ul className="mt-1 max-h-40 overflow-y-auto font-mono text-[11px]">
            {project.extras.map((name) => <li key={name} className="break-all">{name}</li>)}
          </ul>
          {project.extraCount > project.extras.length && <p>{`And ${project.extraCount - project.extras.length} more.`}</p>}
        </div>
      )}
      <TextField label={`Type ${project.name} to confirm`} value={typed} onChange={setTyped} spellCheck={false} autoComplete="off" disabled={busy} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="danger" size="sm" state={busy ? "loading" : "idle"} loadingLabel="Checking and removing…" disabled={!matches}>Remove project</Button>
      </div>
    </form>
  );
}

export function SpaceReviewSection({ target, name, available, onCleaned }: { target: SpaceTarget; name: string; available: boolean; onCleaned: () => Promise<unknown> }) {
  const toast = useToast();
  const key = target === null ? "local" : `${target.user}@${target.host}`;
  const scan = useQuery({ queryKey: ["space-scan", key], queryFn: () => window.api.scanSpace(target), enabled: false, retry: false, staleTime: Infinity, gcTime: Infinity });
  const ready = scan.data?.status === "ready" ? scan.data : null;
  const review = useQuery({ queryKey: ["space-review", key], queryFn: () => window.api.reviewSpace(target), enabled: false, retry: false, staleTime: Infinity, gcTime: Infinity });
  const notes = review.data?.status === "ready" ? review.data.notes : {};
  const [idle, setIdle] = useState<(typeof IDLE)[number]["value"]>("0");
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const check = useAction(
    async () => {
      setSelected(new Set());
      setConfirming(false);
      setRemoving(null);
      const fresh = await scan.refetch();
      if (fresh.isError) throw new Error("The scan stopped before it finished.");
      // The list shows right away; Claude's notes join it a little later.
      if (fresh.data?.status === "ready") void review.refetch();
      return fresh.data;
    },
    {
      loadingMessage: `Looking for caches and projects on ${name}. This can take a minute…`,
      resolve: (data) => (data?.status === "unavailable" ? { state: "error", message: data.reason } : undefined),
    },
  );

  const nameOf = (kind: string, id: string) =>
    kind === "cache" ? ready?.caches.find((c) => c.id === id)?.label ?? id : ready?.projects.find((p) => p.id === id)?.name ?? "Project";
  const clean = useAction(
    (items: SpaceItem[]) => window.api.cleanSpace({ target, items }),
    {
      loadingMessage: "Checking each folder again, then deleting…",
      resultSuccessMs: null,
      resolve: (result) => {
        if (result.status === "unavailable") return { state: "error", message: result.reason };
        const outcome = cleanMessage(result, nameOf);
        toast[outcome.state](`Cleanup on ${name}`, { description: outcome.message });
        return outcome;
      },
      reject: () => ({ state: "error", message: "Cleanup stopped. Scan again to see what was deleted." }),
      onSettled: () => {
        setSelected(new Set());
        setConfirming(false);
        setRemoving(null);
        void scan.refetch().then(onCleaned).catch(() => undefined);
      },
    },
  );

  const caches = (ready?.caches ?? []).filter((c) => c.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  const matching = projectsFor(ready?.projects ?? [], Number(idle));
  const projects = all ? matching : matching.slice(0, SHOWN);
  const chosenCaches = caches.filter((c) => selected.has(`cache:${c.id}`));
  const chosenProjects = matching.filter((p) => selected.has(`project:${p.id}`));
  const total = chosenCaches.reduce((sum, c) => sum + c.bytes, 0) + chosenProjects.reduce((sum, p) => sum + clearableBytes(p), 0);
  const advised = ready ? recommended(ready, matching, notes) : [];
  const busy = clean.busy || check.busy;
  const first = useFirstLoad(ready !== null);

  const toggle = (item: string, on: boolean) => {
    clean.reset();
    setConfirming(false);
    setSelected((now) => {
      const next = new Set(now);
      if (on) next.add(item);
      else next.delete(item);
      return next;
    });
  };
  const run = () =>
    void clean.run([
      ...chosenCaches.map((c): SpaceItem => ({ kind: "cache", id: c.id })),
      ...chosenProjects.map((p): SpaceItem => ({ kind: "parts", id: p.id, parts: p.parts.map((part) => part.path) })),
    ]);

  return (
    <Section
      level={3}
      title="Free up space"
      description="Package caches, files your projects can rebuild, and old projects. Nothing is deleted until you confirm."
      action={
        <Button variant={ready ? "outline" : "primary"} size="sm" state={check.buttonState} loadingLabel="Scanning…" successLabel="Scanned" icon={<FolderSearch size={13} aria-hidden />} disabled={!available || clean.busy} onClick={() => void check.run()}>
          {ready ? "Scan again" : "Scan with Claude"}
        </Button>
      }
    >
      <ResultLine className="empty:hidden" state={check.state} message={check.message} />
      {!ready && (check.busy ? (
        <SkeletonGroup label="Scanning">{[0, 1, 2].map((i) => <SkeletonRow key={i} control="none" />)}</SkeletonGroup>
      ) : (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {`Elsewhere measures the folders on ${name}. Claude Code there gets their names, sizes, dates and git status, never what is inside the files, and adds advice.`}
        </p>
      ))}

      {ready && (
        <>
          <div className="flex items-start gap-3 rounded-[14px] bg-[var(--inset)] px-4 py-3 text-[13px] leading-relaxed" role="status">
            <ClaudeMark size={15} className={cn("mt-[3px]", review.isFetching && "animate-pulse")} />
            <p className="min-w-0">
              {review.isFetching ? "Claude is reviewing the list…" : review.isError ? "Claude didn't finish the review. The list below is from Elsewhere's own checks." : review.data?.status === "unavailable" ? review.data.reason : review.data?.summary}
            </p>
          </div>
          {!ready.complete && <ResultLine state="warning" message="There were too many folders to check them all, so this list is incomplete." />}

          {caches.length > 0 && (
            <Group title="Package caches" hint="Downloaded again the next time a tool needs them.">
              <ul className="flex flex-col gap-2">
                {caches.map((cache, index) => (
                  <StaggerItem key={cache.id} index={index} first={first} className={cn(ROW_CLASS, "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2")}>
                    <div className="min-w-0">
                      <Checkbox
                        label={<span className="font-semibold">{cache.label}</span>}
                        hint={<><span className="break-all font-mono">{cache.path}</span>{cache.blocked && ` · ${cache.blocked}`}{!cache.routine && cache.id !== "playwright" && " · projects share files with it"}</>}
                        checked={selected.has(`cache:${cache.id}`)}
                        onCheckedChange={(on) => toggle(`cache:${cache.id}`, on)}
                        disabled={busy || cache.blocked !== null}
                      />
                      {/* What a cache is doesn't need explaining; a reason to leave it does. */}
                      {notes[`cache:${cache.id}`]?.advice !== "clear" && <div className="pl-7"><Note note={notes[`cache:${cache.id}`]} /></div>}
                    </div>
                    <Size bytes={cache.bytes} />
                  </StaggerItem>
                ))}
              </ul>
            </Group>
          )}

          <Group
            title="Projects"
            hint="Ticking one clears its dependencies and build files. Your code stays. Remove deletes the whole project."
            action={<div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">Not used for<Segmented id={`idle-${key}`} label="Not used for" options={IDLE} value={idle} onChange={(value) => { setIdle(value); setSelected(new Set()); setConfirming(false); }} /></div>}
          >
            {projects.length === 0 && <p className={cn(ROW_CLASS, "px-4 py-3 text-[13px] text-[var(--text-secondary)]")}>{idle === "0" ? "No projects with files to clear." : "No projects with files to clear have been unused this long."}</p>}
            <ul className="flex flex-col gap-2">
              {projects.map((project, index) => {
                const item = `project:${project.id}`;
                const clearable = clearableBytes(project);
                const reasons = project.blockers.join(" · ");
                const label = <><span className="font-semibold">{project.name}</span>{project.linked && <span className="text-[var(--text-secondary)]">{` · worktree${project.branch ? ` on ${project.branch}` : ""}`}</span>}</>;
                const hint = <><span className="break-all">{project.path}</span>{` · ${lastUsed(project.lastUsedAt)}`}{reasons && ` · ${reasons}`}</>;
                return (
                  <StaggerItem key={project.id} index={index} first={first} className={cn(ROW_CLASS, "px-4 py-2")}>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                      <div className="min-w-0">
                        {clearable > 0 ? (
                          <Checkbox label={label} hint={hint} checked={selected.has(item)} onCheckedChange={(on) => toggle(item, on)} disabled={busy || project.inUse !== null} />
                        ) : (
                          <div className="py-1.5 pl-7">
                            <div className="text-sm leading-snug">{label}</div>
                            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{hint}</div>
                          </div>
                        )}
                        <div className="pl-7"><Note note={notes[item]} /></div>
                      </div>
                      <span className="flex items-center gap-2">
                        {project.blockers.length === 0 && removing !== project.id && (
                          <Button variant="outline" size="sm" disabled={busy} aria-label={`Remove ${project.name}`} onClick={() => { clean.reset(); setRemoving(project.id); }}>Remove…</Button>
                        )}
                        <Size bytes={clearable > 0 ? clearable : project.bytes} />
                      </span>
                    </div>
                    <Collapse open={removing === project.id}>
                      <RemovePanel project={project} busy={clean.busy} onCancel={() => setRemoving(null)} onRemove={() => void clean.run([{ kind: "project", id: project.id, name: project.name, state: project.state }])} />
                    </Collapse>
                  </StaggerItem>
                );
              })}
            </ul>
            {matching.length > SHOWN && <Button className="self-start" variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${matching.length}`}</Button>}
          </Group>

          {/* The confirmation opens inside the bar, next to the button that asked for it. */}
          <div className="sticky bottom-3 z-10 rounded-[14px] border border-[var(--hairline)] bg-[var(--card,#fff)] px-4 py-2.5 shadow-[0_6px_20px_oklch(0_0_0/0.10)]">
            <Collapse open={confirming}>
              <section aria-label="Confirm cleanup" className="flex flex-col gap-3 pb-3 pt-1">
                <p className="text-[15px] font-semibold">{`Delete ${formatBytes(total)} on ${name}?`}</p>
                <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-[10px] bg-[var(--inset)] px-3 py-2 text-xs">
                  {[...chosenCaches.map((c) => ({ path: c.path, bytes: c.bytes })), ...chosenProjects.flatMap((p) => p.parts.map((part) => ({ path: `${p.path}/${part.path}`, bytes: part.bytes })))].map((row) => (
                    <li key={row.path} className="flex justify-between gap-3">
                      <span className="min-w-0 break-all font-mono">{row.path}</span>
                      <span className="shrink-0 tabular-nums">{formatBytes(row.bytes)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">Install and build again when you come back to these projects. A project that is in use is skipped.</p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" disabled={clean.busy} onClick={() => setConfirming(false)}>Cancel</Button>
                  <Button variant="danger" size="sm" state={clean.busy ? "loading" : "idle"} loadingLabel="Deleting…" onClick={run}>{`Delete ${formatBytes(total)}`}</Button>
                </div>
              </section>
            </Collapse>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[var(--text-secondary)]">{selected.size === 0 ? "Nothing chosen yet." : `${selected.size} chosen · ${formatBytes(total)}`}</span>
              {!confirming && (
                <span className="flex gap-2">
                  {advised.length > 0 && <Button variant="outline" size="sm" disabled={busy} onClick={() => { clean.reset(); setSelected(new Set(advised)); }}>Choose what Claude suggests</Button>}
                  {chosenProjects.length > 0 ? (
                    <Button variant="primary" size="sm" disabled={busy} onClick={() => { clean.reset(); setConfirming(true); }}>{`Review ${formatBytes(total)}`}</Button>
                  ) : (
                    <Button variant="danger" size="sm" state={clean.busy && removing === null ? "loading" : "idle"} loadingLabel="Clearing…" disabled={chosenCaches.length === 0 || busy} onClick={run}>
                      {chosenCaches.length === 0 ? "Clear" : `Clear ${formatBytes(total)}`}
                    </Button>
                  )}
                </span>
              )}
            </div>
          </div>
          <ResultLine className="empty:hidden" variant="filled" state={clean.state} message={clean.message} />

          {ready.others.length > 0 && (
            <Group title="Other large folders" hint="For you to look at. Elsewhere doesn't delete these.">
              <ul className="divide-y divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4">
                {ready.others.map((other) => (
                  <li key={other.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="break-all font-mono text-xs">{other.path}</div>
                      <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{lastUsed(other.lastUsedAt).replace("used", "changed").replace("Used", "Changed")}</div>
                      <Note note={notes[`other:${other.path}`]} />
                    </div>
                    <Size bytes={other.bytes} />
                  </li>
                ))}
              </ul>
            </Group>
          )}
        </>
      )}
    </Section>
  );
}
