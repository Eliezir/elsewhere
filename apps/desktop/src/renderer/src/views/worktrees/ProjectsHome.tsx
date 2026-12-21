import { ChevronRight, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/controls";
import { useNavigate } from "@/lib/nav-context";
import type { Worktree } from "@/data/types";
import { formatBytes } from "@/lib/format";
import { originOf } from "@/lib/origin";
import { staleInfo } from "@/lib/stale";
import { useHostName } from "@/lib/useHost";
import { ageDays, type ProjectGroup, type SizeMap } from "@/lib/worktreeModel";
import { Pill } from "@/components/Tile";
import { SkeletonBar, SkeletonGroup, SkeletonRow } from "@/components/ui";
import { ROW_CLASS, StaggerItem, useFirstLoad } from "@/components/projects/motion";
import { formatAge, ProjectMark, StateBar, STATE_META } from "./parts";

interface Stats {
  group: ProjectGroup;
  toClean: Worktree[];
  cleanBytes: number;
  lastActive: number;
  onVm: number;
  modified: number;
  pending: number;
  origins: { label: string; count: number }[];
}

const ORIGIN_LABEL: Record<string, string> = { conductor: "Conductor", t3code: "T3 Code", claude: "Claude agents", manual: "manual" };

function statsFor(group: ProjectGroup, sizes: SizeMap, days: number): Stats {
  const toClean = group.trees.filter((tree) => staleInfo(tree, days).stale);
  const origins = new Map<string, number>();
  for (const tree of group.trees) {
    if (tree.isMain) continue;
    const origin = originOf(tree);
    const label = ORIGIN_LABEL[origin.kind];
    if (!label) continue;
    origins.set(label, (origins.get(label) ?? 0) + 1);
  }
  return {
    group,
    toClean,
    cleanBytes: toClean.reduce((sum, tree) => sum + (sizes[tree.id] ?? 0), 0),
    lastActive: Math.max(0, ...group.trees.map((tree) => tree.lastActive)),
    onVm: group.trees.filter((tree) => tree.location === "vm").length,
    modified: group.trees.filter((tree) => tree.modified > 0).length,
    pending: group.trees.filter((tree) => sizes[tree.id] == null).length,
    origins: [...origins.entries()].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count })),
  };
}

function sizeLabel(bytes: number, pending: number, total: number): string {
  if (total > 0 && pending === total) return "…";
  return `${formatBytes(bytes)}${pending > 0 ? "+" : ""}`;
}

function lastActiveLabel(stats: Stats, now: number): string {
  if (stats.lastActive === 0) return "no activity yet";
  const days = ageDays({ lastActive: stats.lastActive }, now);
  return days < 1 ? "active today" : `active ${formatAge(days)} ago`;
}

interface ProjectsHomeProps {
  groups: ProjectGroup[];
  sizes: SizeMap;
  icons: Record<string, { icon: string | null } | undefined>;
  now: number;
  days: number;
  loading: boolean;
  problem: ReactNode;
  onOpen: (repo: string) => void;
  onCleanup: () => void;
}

export function ProjectsHome({ groups, sizes, icons, now, days, loading, problem, onOpen, onCleanup }: ProjectsHomeProps) {
  const host = useHostName();
  const go = useNavigate();
  const stats = groups.map((group) => statsFor(group, sizes, days));
  const worktrees = stats.reduce((sum, entry) => sum + entry.group.trees.length, 0);
  const bytes = stats.reduce((sum, entry) => sum + entry.group.bytes, 0);
  const pending = stats.reduce((sum, entry) => sum + entry.pending, 0);
  const toClean = stats.reduce((sum, entry) => sum + entry.toClean.length, 0);
  const cleanBytes = stats.reduce((sum, entry) => sum + entry.cleanBytes, 0);
  const first = useFirstLoad(!loading);

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Projects</h1>
          <div className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {loading ? <SkeletonBar width={220} height={11} /> : `${stats.length} projects · ${worktrees} worktrees · ${sizeLabel(bytes, pending, worktrees)} on disk`}
          </div>
        </div>
        {toClean > 0 ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-[var(--status-warning-fill)] py-1.5 pl-4 pr-2 text-[13px]">
            <span>
              <span className="font-semibold text-[var(--status-warning-text)]">{`${toClean} worktrees`}</span>
              <span className="text-[var(--text-secondary)]">{` are old or merged${pending > 0 ? "" : ` · ${formatBytes(cleanBytes)} to free`}`}</span>
            </span>
            <Button size="sm" variant="outline" onClick={onCleanup}>
              Clean up
            </Button>
          </div>
        ) : (
          !loading && <div className="rounded-[14px] bg-[var(--status-positive-fill)] px-4 py-2 text-[13px] font-medium text-[var(--status-positive-text)]">Everything is tidy</div>
        )}
      </div>
      {problem}
      {loading ? (
        <SkeletonGroup label="Reading your worktrees">
          {[0, 1, 2].map((i) => <SkeletonRow key={i} />)}
        </SkeletonGroup>
      ) : (
        <ul className="flex flex-col gap-2 pb-6">
          {stats.map((entry, index) => (
            <StaggerItem key={entry.group.repo} index={index} first={first}>
              <button
                type="button"
                onClick={() => onOpen(entry.group.repo)}
                className={`${ROW_CLASS} ui-pressable no-drag grid w-full grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 text-left`}
              >
                <ProjectMark repo={entry.group.repo} icon={icons[entry.group.repo]?.icon} size="md" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{entry.group.repo}</div>
                  <div className="truncate text-xs text-[var(--text-secondary)]">
                    {`${entry.group.trees.length} worktrees · ${sizeLabel(entry.group.bytes, entry.pending, entry.group.trees.length)} · ${lastActiveLabel(entry, now)}`}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {entry.onVm > 0 && <Pill tone="ok">{`${entry.onVm} on ${host}`}</Pill>}
                    {entry.modified > 0 && <Pill tone="warn">{`${entry.modified} with changes`}</Pill>}
                    {entry.origins.slice(0, 3).map((origin) => (
                      <Pill key={origin.label}>{`${origin.count} ${origin.label}`}</Pill>
                    ))}
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <StateBar states={entry.group.states} />
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                    {(["active", "idle", "stale", "merged", "both"] as const).map((state) =>
                      entry.group.states[state] > 0 ? (
                        <span key={state} className="flex items-center gap-1.5">
                          <span className="size-1.5 rounded-full" style={{ background: STATE_META[state].color }} />
                          {`${entry.group.states[state]} ${STATE_META[state].label.toLowerCase()}`}
                        </span>
                      ) : null,
                    )}
                  </div>
                </div>
                <span className="flex items-center gap-3">
                  {entry.toClean.length > 0 && <Pill tone="warn">{`${entry.toClean.length} to clean`}</Pill>}
                  <ChevronRight size={16} aria-hidden className="text-[var(--text-muted)]" />
                </span>
              </button>
            </StaggerItem>
          ))}
          <li>
            <button
              type="button"
              onClick={() => go("settings")}
              className="ui-pressable no-drag flex w-full items-center justify-between gap-3 rounded-[14px] border border-dashed border-[var(--hairline)] px-4 py-3 text-left text-[13px] text-[var(--text-secondary)] hover:border-[var(--state-row-border-hover)] hover:bg-[var(--state-row-hover)]"
            >
              <span>{stats.length === 0 ? "No worktrees yet. Add a repository in Settings." : "Add a repository in Settings"}</span>
              <Plus size={16} aria-hidden />
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
