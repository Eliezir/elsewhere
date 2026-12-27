import type { SpaceCleanResult, SpaceNote, SpaceProject, SpaceReady } from "@vmc/shared";
import { formatBytes } from "./format";

const DAY_MS = 86_400_000;

export const clearableBytes = (project: SpaceProject): number => project.parts.reduce((sum, part) => sum + part.bytes, 0);

export function lastUsed(at: number | null, now = Date.now()): string {
  if (at === null) return "Last used unknown";
  const days = Math.max(0, Math.floor((now - at) / DAY_MS));
  if (days === 0) return "Used today";
  if (days === 1) return "Used yesterday";
  if (days < 60) return `Used ${days} days ago`;
  const months = Math.floor(days / 30.4);
  return months < 24 ? `Used ${months} months ago` : `Used ${Math.floor(days / 365)} years ago`;
}

/** Projects worth showing for the chosen idle time, the ones that free the most first. */
export function projectsFor(projects: readonly SpaceProject[], idleDays: number, now = Date.now()): SpaceProject[] {
  const gain = (project: SpaceProject) => Math.max(clearableBytes(project), project.blockers.length === 0 ? project.bytes ?? 0 : 0);
  return projects
    .filter((p) => (idleDays === 0 || (p.lastUsedAt !== null && now - p.lastUsedAt >= idleDays * DAY_MS)) && (clearableBytes(p) > 0 || p.blockers.length === 0))
    .sort((a, b) => gain(b) - gain(a));
}

/** Keys Claude recommends clearing that can be cleared now. */
export function recommended(scan: SpaceReady, shown: readonly SpaceProject[], notes: Record<string, SpaceNote>): string[] {
  const wanted = (key: string) => notes[key]?.advice === "clear";
  return [
    ...scan.caches.filter((c) => c.routine && c.blocked === null && c.bytes > 0).map((c) => `cache:${c.id}`),
    ...shown.filter((p) => p.inUse === null && clearableBytes(p) > 0).map((p) => `project:${p.id}`),
  ].filter(wanted);
}

export function cleanMessage(result: Extract<SpaceCleanResult, { status: "done" }>, names: (kind: string, id: string) => string): { state: "success" | "warning"; message: string } {
  const freed = result.results.reduce((sum, r) => sum + r.freedBytes, 0);
  const left = result.results.filter((r) => r.state !== "cleaned");
  const reasons = left.slice(0, 3).map((r) => `${names(r.kind, r.id)}: ${(r.reason ?? "not finished").replace(/^./, (c) => c.toLowerCase())}.`);
  if (left.length > 3) reasons.push(`${left.length - 3} more were skipped.`);
  return {
    state: left.length > 0 ? "warning" : "success",
    message: [left.length === result.results.length ? "Nothing was deleted." : `Cleared ${formatBytes(freed)}. ${formatBytes(result.freeBytes)} free now.`, ...reasons].join(" "),
  };
}
