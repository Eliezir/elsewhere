import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ROUTINE_KINDS, RoutineSchema, routineDueAt, type Routine, type RoutineInput, type RoutineKind, type Routines, type SpaceCleanInput, type SpaceCleanResult, type SpaceItem, type SpaceReady, type SpaceScan, type SpaceTarget } from "@vmc/shared";
import { spaceKey } from "./space";

const DAY_MS = 86_400_000;
const RETRY_MS = 6 * 60 * 60_000;
const DEFAULT: Routine = { every: "off", idleDays: 60, since: 0, last: null };

export function formatSize(bytes: number): string {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

/** What a routine may delete. Whole projects are never in this list. */
export function routineItems(kind: "caches" | "parts", scan: SpaceReady, idleDays: number, now: number): SpaceItem[] {
  if (kind === "caches") return scan.caches.filter((c) => c.routine && c.blocked === null && c.bytes > 0).map((c) => ({ kind: "cache", id: c.id }));
  return scan.projects
    .filter((p) => p.inUse === null && p.lastUsedAt !== null && now - p.lastUsedAt >= idleDays * DAY_MS && p.parts.some((part) => part.bytes > 0))
    .map((p) => ({ kind: "parts", id: p.id, parts: p.parts.map((part) => part.path), minIdleDays: idleDays }));
}

interface Sources {
  file: () => string;
  now: () => number;
  scan: (target: SpaceTarget) => Promise<SpaceScan>;
  clean: (input: SpaceCleanInput) => Promise<SpaceCleanResult>;
  computers: () => { target: SpaceTarget; name: string }[];
  notify: (title: string, body: string) => void;
}

export function createCleanupRoutines(sources: Sources) {
  let queue: Promise<unknown> = Promise.resolve();
  let ticking = false;
  const failedAt = new Map<string, number>();

  async function load(): Promise<Record<string, Partial<Routines>>> {
    try {
      const raw = JSON.parse(await readFile(sources.file(), "utf8")) as Record<string, Record<string, unknown>>;
      return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Object.fromEntries(
        ROUTINE_KINDS.flatMap((kind) => {
          const parsed = RoutineSchema.safeParse(value?.[kind]);
          return parsed.success ? [[kind, parsed.data]] : [];
        }),
      )]));
    } catch {
      // Without a readable file every routine is off.
      return {};
    }
  }

  async function read(target: SpaceTarget): Promise<Routines> {
    const saved = (await load())[spaceKey(target)] ?? {};
    return { caches: saved.caches ?? DEFAULT, parts: saved.parts ?? DEFAULT, projects: saved.projects ?? DEFAULT };
  }

  function update(target: SpaceTarget, kind: RoutineKind, change: (routine: Routine) => Routine): Promise<Routines> {
    const next = queue.then(async () => {
      const all = await load();
      const routines = { ...(await read(target)) };
      routines[kind] = change(routines[kind]);
      all[spaceKey(target)] = routines;
      const file = sources.file();
      await mkdir(join(file, ".."), { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      await writeFile(temp, `${JSON.stringify(all)}\n`, { mode: 0o600 });
      await rename(temp, file);
      return routines;
    });
    queue = next.catch(() => undefined);
    return next;
  }

  /** The first run is one full period after turning it on, never right away. */
  const set = ({ target, kind, every, idleDays }: RoutineInput) =>
    update(target, kind, (routine) => ({ ...routine, every, idleDays, since: routine.every === every ? routine.since : sources.now() }));

  async function runDue(target: SpaceTarget, name: string): Promise<void> {
    const now = sources.now();
    const isDue = (routine: Routine) => {
      const at = routineDueAt(routine);
      return at !== null && now >= at;
    };
    const routines = await read(target);
    const due = ROUTINE_KINDS.filter((kind) => isDue(routines[kind]));
    const key = spaceKey(target);
    if (due.length === 0 || now - (failedAt.get(key) ?? Number.NEGATIVE_INFINITY) < RETRY_MS) return;
    const scan = await sources.scan(target);
    if (scan.status !== "ready") {
      failedAt.set(key, now);
      return;
    }
    for (const kind of due) {
      // Read it again: it can be turned off while the scan runs.
      const routine = (await read(target))[kind];
      if (!isDue(routine)) continue;
      let text: string;
      if (kind === "projects") {
        const old = scan.projects.filter((p) => p.blockers.length === 0 && p.lastUsedAt !== null && now - p.lastUsedAt >= routine.idleDays * DAY_MS);
        text = old.length === 0 ? "No old projects to review." : `${old.length} old ${old.length === 1 ? "project" : "projects"} you can remove.`;
        if (old.length > 0) sources.notify(`Old projects on ${name}`, `${text} Open Cleanup to review ${old.length === 1 ? "it" : "them"}.`);
      } else {
        const items = routineItems(kind, scan, routine.idleDays, now);
        if (items.length === 0) text = "Nothing to clear.";
        else {
          const result = await sources.clean({ target, items });
          if (result.status !== "done") {
            failedAt.set(key, now);
            continue;
          }
          const freed = result.results.reduce((sum, r) => sum + r.freedBytes, 0);
          const left = result.results.filter((r) => r.state !== "cleaned").length;
          text = `Cleared ${formatSize(freed)}.${left > 0 ? ` Skipped ${left}.` : ""}`;
          if (freed > 0) sources.notify(`Cleanup on ${name}`, `${kind === "caches" ? "Package caches" : "Old project files"}: ${text}`);
        }
      }
      await update(target, kind, (current) => ({ ...current, since: now, last: { at: now, text } }));
    }
  }

  async function tick(): Promise<void> {
    if (ticking) return;
    ticking = true;
    try {
      for (const { target, name } of sources.computers()) await runDue(target, name).catch(() => undefined);
    } finally {
      ticking = false;
    }
  }

  return { read, set, tick };
}

export const routinesFile = () => join(process.env.VMC_HOME ?? join(homedir(), ".vm-companion"), "cleanup-routines-v1.json");
