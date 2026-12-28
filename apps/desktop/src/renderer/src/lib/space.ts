import type { SpaceCache, SpaceCleanResult, SpaceItem, SpaceNote, SpaceProject, SpaceReady } from "@vmc/shared";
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

const idleFor = (project: SpaceProject, days: number, now: number) => days === 0 || (project.lastUsedAt !== null && now - project.lastUsedAt >= days * DAY_MS);

/** A project that can be deleted as a whole. */
export const removable = (project: SpaceProject): boolean => project.blockers.length === 0;
export const clearable = (project: SpaceProject): boolean => project.inUse === null && clearableBytes(project) > 0;

/** Projects unused for the chosen time: the ones that can be deleted first, then by size. */
export function projectsFor(projects: readonly SpaceProject[], idleDays: number, now = Date.now()): SpaceProject[] {
  return projects.filter((p) => idleFor(p, idleDays, now)).sort((a, b) => Number(removable(b)) - Number(removable(a)) || (b.bytes ?? 0) - (a.bytes ?? 0));
}

/** Projects with dependencies or build files to clear, largest first. */
export function dependenciesFor(projects: readonly SpaceProject[], idleDays: number, now = Date.now()): SpaceProject[] {
  return projects.filter((p) => idleFor(p, idleDays, now) && clearableBytes(p) > 0).sort((a, b) => clearableBytes(b) - clearableBytes(a));
}

/** What is chosen, across all sections: "cache:<id>", "parts:<project id>" or "project:<project id>". */
export type Choice = ReadonlySet<string>;

export interface Chosen {
  caches: SpaceCache[];
  parts: SpaceProject[];
  projects: SpaceProject[];
  bytes: number;
  count: number;
  items: SpaceItem[];
}

export function chosenFrom(scan: SpaceReady, choice: Choice): Chosen {
  const caches = scan.caches.filter((c) => choice.has(`cache:${c.id}`) && c.blocked === null);
  const projects = scan.projects.filter((p) => choice.has(`project:${p.id}`) && removable(p));
  // Deleting a project takes its dependencies with it, so they don't count twice.
  const parts = scan.projects.filter((p) => choice.has(`parts:${p.id}`) && clearable(p) && !projects.includes(p));
  return {
    caches, parts, projects,
    bytes: caches.reduce((sum, c) => sum + c.bytes, 0) + parts.reduce((sum, p) => sum + clearableBytes(p), 0) + projects.reduce((sum, p) => sum + (p.bytes ?? 0), 0),
    count: caches.length + parts.length + projects.length,
    items: [
      ...caches.map((c): SpaceItem => ({ kind: "cache", id: c.id })),
      ...parts.map((p): SpaceItem => ({ kind: "parts", id: p.id, parts: p.parts.map((part) => part.path) })),
      ...projects.map((p): SpaceItem => ({ kind: "project", id: p.id, name: p.name, state: p.state })),
    ],
  };
}

/** The shortcuts on Overview. Stores that projects share files with are never suggested. */
export function suggestions(scan: SpaceReady, notes: Record<string, SpaceNote>, idleDays: number, now = Date.now()): Record<"caches" | "parts" | "projects" | "claude", string[]> {
  const caches = scan.caches.filter((c) => c.routine && c.blocked === null && c.bytes > 0).map((c) => c.id);
  const advice = (key: string) => notes[key]?.advice;
  return {
    caches: caches.map((id) => `cache:${id}`),
    parts: dependenciesFor(scan.projects, idleDays, now).filter(clearable).map((p) => `parts:${p.id}`),
    projects: projectsFor(scan.projects, idleDays, now).filter(removable).map((p) => `project:${p.id}`),
    claude: [
      ...caches.filter((id) => advice(`cache:${id}`) === "clear").map((id) => `cache:${id}`),
      ...scan.projects.flatMap((p) => {
        const wanted = advice(`project:${p.id}`);
        return wanted === "remove" && removable(p) ? [`project:${p.id}`] : (wanted === "remove" || wanted === "clear") && clearable(p) ? [`parts:${p.id}`] : [];
      }),
    ],
  };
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
