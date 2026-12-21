import { motion } from "motion/react";
import type { ToolsInfo } from "@vmc/shared";
import { OriginBadge } from "@/components/OriginBadge";
import { Pill } from "@/components/Tile";
import { ROW_CLASS } from "@/components/projects/motion";
import { useMotionPreset } from "@/lib/motion";
import type { Worktree } from "@/data/types";
import { formatBytes } from "@/lib/format";
import type { Origin } from "@/lib/origin";
import { useHostName } from "@/lib/useHost";
import { placeLabel } from "@/lib/worktrees";
import { ageDays, stateOf } from "@/lib/worktreeModel";
import { formatAge, Rename, SizeBar, StateChip, STATE_META } from "./parts";

export type RowStyle = "cards" | "terminal";

export const ROW_STYLES: { value: RowStyle; label: string }[] = [
  { value: "cards", label: "Rows" },
  { value: "terminal", label: "Terminal" },
];

interface WorktreeRowProps {
  style: RowStyle;
  tree: Worktree;
  alias: string | undefined;
  size: number | null | undefined;
  maxSize: number;
  now: number;
  days: number;
  origin: Origin;
  tools: ToolsInfo | undefined;
  selected: boolean;
  index: number;
  hasTwin: boolean;
  onSelect: () => void;
  onAlias: (label: string | null) => void;
}


function Badges({ tree, origin, tools, hasTwin }: Pick<WorktreeRowProps, "tree" | "origin" | "tools" | "hasTwin">) {
  const host = useHostName();
  return (
    <>
      <Pill tone={tree.location === "vm" ? "ok" : "neutral"}>{placeLabel(tree.location, host)}</Pill>
      {hasTwin && <Pill>{tree.location === "mac" ? `also on ${host}` : "also on Mac"}</Pill>}
      {(origin.kind === "conductor" || origin.kind === "t3code" || origin.kind === "claude") && <OriginBadge origin={origin} tools={tools} />}
    </>
  );
}

function Work({ tree }: { tree: Worktree }) {
  return (
    <>
      {tree.modified > 0 && <Pill tone="warn">{`${tree.modified} modified`}</Pill>}
      {(tree.ahead > 0 || tree.behind > 0) && <Pill>{`↑${tree.ahead} ↓${tree.behind}`}</Pill>}
      {tree.sessions.length > 0 && <Pill>{`${tree.sessions.length} ${tree.sessions.length === 1 ? "session" : "sessions"}`}</Pill>}
    </>
  );
}

function CardRow(props: WorktreeRowProps) {
  const { tree, alias, size, maxSize, now, days, selected, index, onSelect, onAlias } = props;
  const preset = useMotionPreset();
  const state = stateOf(tree, now, days);
  const meta = STATE_META[state];
  return (
    <motion.button
      type="button"
      {...preset.staggerItem(index)}
      onClick={onSelect}
      aria-pressed={selected}
      className={`${ROW_CLASS} ui-pressable no-drag grid w-full min-w-0 cursor-default grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left outline-none ${selected ? "!border-[var(--accent)] !bg-[var(--state-row-hover)] shadow-[0_0_0_1px_var(--accent)]" : ""}`}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="font-mono text-sm" style={{ color: meta.color }}>⎇</span>
          <span className="truncate font-mono text-[13px] font-medium text-[var(--text-primary)]" title={tree.branch ?? "detached HEAD"}>{tree.branch ?? "detached HEAD"}</span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="truncate text-xs text-[var(--text-secondary)]">{alias ?? tree.name}</span>
          <Badges {...props} />
          <Rename tree={tree} alias={alias} onAlias={onAlias} />
          <Work tree={tree} />
        </div>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="flex items-center gap-2">
          <StateChip state={state} />
          <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">{formatAge(ageDays(tree, now))}</span>
        </span>
        <span className="flex w-[120px] items-center gap-2">
          <span className="flex-1"><SizeBar value={size ?? 0} max={maxSize} color={meta.color} /></span>
          <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">{typeof size === "number" ? formatBytes(size) : "…"}</span>
        </span>
      </div>
    </motion.button>
  );
}

export const TERMINAL_COLUMNS = "grid-cols-[14px_minmax(0,1.3fr)_minmax(0,1.2fr)_88px_72px_88px_64px]";

function TerminalRow(props: WorktreeRowProps) {
  const { tree, alias, size, now, days, selected, index, hasTwin, onSelect } = props;
  const host = useHostName();
  const preset = useMotionPreset();
  const state = stateOf(tree, now, days);
  const meta = STATE_META[state];
  const work = [tree.modified > 0 ? `${tree.modified}~` : "", tree.ahead > 0 ? `↑${tree.ahead}` : "", tree.behind > 0 ? `↓${tree.behind}` : ""].filter(Boolean).join(" ");
  return (
    <motion.button
      type="button"
      {...preset.staggerItem(index)}
      onClick={onSelect}
      aria-pressed={selected}
      className={`ui-row no-drag grid w-full shrink-0 cursor-default items-center gap-3 rounded-lg border px-3 py-2 text-left font-mono text-xs outline-none ${TERMINAL_COLUMNS} ${selected ? "border-[var(--accent)] bg-[var(--status-positive-fill)]" : "border-transparent hover:bg-[var(--state-row-hover)]"}`}
    >
      <span className="size-2 rounded-full" style={{ background: meta.color }} />
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[13px] text-[var(--text-primary)]">{alias ?? tree.name}</span>
        <span className="shrink-0 text-[10px] uppercase text-[var(--text-muted)]">{placeLabel(tree.location, host)}</span>
        {hasTwin && <span className="shrink-0 text-[10px] text-[var(--text-muted)]">⇄</span>}
      </span>
      <span className="truncate text-[var(--text-secondary)]">{tree.branch ?? "detached"}</span>
      <span className="tabular-nums text-[var(--status-warning-text)]">{work}</span>
      <span className="text-right tabular-nums text-[var(--text-secondary)]">{typeof size === "number" ? formatBytes(size) : "…"}</span>
      <span style={{ color: meta.color }}>{meta.label.toLowerCase()}</span>
      <span className="text-right tabular-nums text-[var(--text-secondary)]">{formatAge(ageDays(tree, now))}</span>
    </motion.button>
  );
}

export function WorktreeRow(props: WorktreeRowProps) {
  if (props.style === "terminal") return <TerminalRow {...props} />;
  return <CardRow {...props} />;
}
