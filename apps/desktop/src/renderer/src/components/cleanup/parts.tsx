import type { SpaceNote, SpaceProject } from "@vmc/shared";
import type { ReactNode } from "react";
import { ClaudeMark } from "@/components/ClaudeMark";
import { ROW_CLASS } from "@/components/projects/motion";
import { Checkbox } from "@/components/ui";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Size({ bytes }: { bytes: number | null }) {
  return <span className="shrink-0 rounded-md bg-[var(--status-positive-fill)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--accent)]">{bytes === null ? "Not measured" : formatBytes(bytes)}</span>;
}

export function Note({ note }: { note: SpaceNote | undefined }) {
  if (!note) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      <ClaudeMark size={11} className="mt-[4px]" />
      <span className="min-w-0"><span className="sr-only">Claude: </span>{note.text}</span>
    </p>
  );
}

export function ProjectName({ project }: { project: SpaceProject }) {
  return (
    <>
      <span className="font-semibold">{project.name}</span>
      {project.linked && <span className="text-[var(--text-secondary)]">{` · worktree${project.branch ? ` on ${project.branch}` : ""}`}</span>}
    </>
  );
}

/** One line of a cleanup list. Without `onChange` it can't be chosen and has no checkbox. */
export function Row({ label, hint, bytes, note, checked = false, onChange, disabled }: {
  label: ReactNode; hint: ReactNode; bytes: number | null; note?: SpaceNote; checked?: boolean; onChange?: (on: boolean) => void; disabled?: boolean;
}) {
  return (
    <li className={cn(ROW_CLASS, "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2")}>
      <div className="min-w-0">
        {onChange ? <Checkbox label={label} hint={hint} checked={checked} onCheckedChange={onChange} disabled={disabled} /> : (
          <div className="py-1.5">
            <div className="text-sm leading-snug">{label}</div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{hint}</div>
          </div>
        )}
        {note && <div className={onChange ? "pl-7" : undefined}><Note note={note} /></div>}
      </div>
      <Size bytes={bytes} />
    </li>
  );
}
