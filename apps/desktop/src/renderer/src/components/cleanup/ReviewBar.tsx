import type { SpaceProject, SpaceReady } from "@vmc/shared";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/controls";
import { HoldButton } from "@/components/HoldButton";
import { ResultLine } from "@/components/ui";
import { Collapse } from "@/components/ui/Collapse";
import { formatBytes } from "@/lib/format";
import { chosenFrom, clearableBytes } from "@/lib/space";
import type { Space } from "./useSpace";

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[13px] font-semibold">{title}</p>
      <p className="text-xs text-[var(--text-secondary)]">{note}</p>
      <ul className="mt-1.5 flex flex-col gap-1.5 rounded-[10px] bg-[var(--inset)] px-3 py-2 text-xs">{children}</ul>
    </div>
  );
}

function Line({ path, bytes, children }: { path: string; bytes: number | null; children?: ReactNode }) {
  return (
    <li>
      <div className="flex justify-between gap-3">
        <span className="min-w-0 break-all font-mono">{path}</span>
        <span className="shrink-0 tabular-nums">{bytes === null ? "–" : formatBytes(bytes)}</span>
      </div>
      {children}
    </li>
  );
}

/** Files git ignores, such as .env. They go with the project and exist nowhere else. */
function Lost({ project }: { project: SpaceProject }) {
  if (project.extraCount === 0) return null;
  const more = project.extraCount - project.extras.length;
  return (
    <details className="mt-0.5 text-[var(--status-warning-text)]" open={project.extraCount <= 3}>
      <summary className="cursor-pointer">{`${project.extraCount} not in git, can't be restored`}</summary>
      <ul className="mt-0.5 pl-3 font-mono text-[11px]">
        {project.extras.map((name) => <li key={name} className="break-all">{name}</li>)}
        {more > 0 && <li>{`and ${more} more`}</li>}
      </ul>
    </details>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Stays at the bottom while something is chosen in any section. One review and one confirmation for all of it. */
export function ReviewBar({ space, scan, name }: { space: Space; scan: SpaceReady; name: string }) {
  const [reviewing, setReviewing] = useState(false);
  const chosen = chosenFrom(scan, space.choice);
  const empty = chosen.count === 0;
  const { scanning } = space;
  useEffect(() => {
    if (empty || scanning) setReviewing(false);
  }, [empty, scanning]);
  if (empty && !space.cleaning && !space.result) return null;
  const total = formatBytes(chosen.bytes);
  const confirm = () => space.run(chosen.items);

  return (
    <div className="sticky bottom-3 z-10 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 py-2.5 shadow-[0_6px_20px_oklch(0_0_0/0.10)]">
      <Collapse open={reviewing && !space.cleaning && !empty}>
        <section aria-label="Confirm cleanup" className="flex flex-col gap-3 pb-3 pt-1">
          <p className="text-[15px] font-semibold">{`Delete ${total} on ${name}?`}</p>
          <div className="flex max-h-[42vh] flex-col gap-3 overflow-y-auto">
            {chosen.projects.length > 0 && (
              <Group title={count(chosen.projects.length, "whole project", "whole projects")} note="Deleted for good. Commits stay on the remote. A worktree's commits stay in its main checkout and may not be pushed yet.">
                {chosen.projects.map((p) => <Line key={p.id} path={p.path} bytes={p.bytes}><Lost project={p} /></Line>)}
              </Group>
            )}
            {chosen.parts.length > 0 && (
              <Group title={`Dependencies and build files of ${count(chosen.parts.length, "project", "projects")}`} note="Your code stays. Install and build again when you come back to them.">
                {chosen.parts.map((p) => (
                  <Line key={p.id} path={p.path} bytes={clearableBytes(p)}>
                    <p className="break-all text-[var(--text-secondary)]">{p.parts.slice(0, 4).map((part) => part.path).join(", ")}{p.parts.length > 4 && ` and ${p.parts.length - 4} more`}</p>
                  </Line>
                ))}
              </Group>
            )}
            {chosen.caches.length > 0 && (
              <Group title={count(chosen.caches.length, "package cache", "package caches")} note="Downloaded again the next time a tool needs them.">
                {chosen.caches.map((c) => <Line key={c.id} path={c.path} bytes={c.bytes} />)}
              </Group>
            )}
          </div>
        </section>
      </Collapse>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
        {space.cleaning ? <ResultLine state="loading" message="Checking each item again, then deleting…" />
          : empty ? <ResultLine state={space.result?.state ?? "idle"} message={space.result?.message} className="flex-1" />
          : <span className="text-xs text-[var(--text-secondary)]">{`${chosen.count} chosen · ${total}`}</span>}
        {!space.cleaning && (
          <span className="flex items-center gap-2">
            {reviewing && !empty ? <Button variant="ghost" size="sm" onClick={() => setReviewing(false)}>Back</Button>
              : <Button variant="ghost" size="sm" disabled={scanning} onClick={space.clear}>{empty ? "Close" : "Clear choice"}</Button>}
            {!empty && (!reviewing ? <Button variant="primary" size="sm" disabled={scanning} onClick={() => setReviewing(true)}>{`Review ${total}`}</Button>
              : chosen.projects.length > 0 ? <HoldButton tone="danger" className="!px-3.5 !py-1.5 text-xs" holdingLabel="Keep holding…" disabled={scanning} onConfirm={confirm}>{`Hold to delete ${total}`}</HoldButton>
              : <Button variant="danger" size="sm" disabled={scanning} onClick={confirm}>{`Delete ${total}`}</Button>)}
          </span>
        )}
      </div>
    </div>
  );
}
