import type { PhoneSpace, PhoneSpaceClean, PhoneSpaceItem } from "@vmc/shared/phone";
import type { SpaceCleanInput, SpaceCleanResult, SpaceItem, SpaceReady, SpaceScan } from "@vmc/shared";

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30;
/** Smaller than this isn't worth a row on a phone. */
const MIN_BYTES = 10 * 1024 ** 2;

interface Engine {
  scan: () => Promise<SpaceScan>;
  clean: (input: SpaceCleanInput) => Promise<SpaceCleanResult>;
  now?: () => number;
}

/** What the phone may clear: download caches, and the dependencies and build files of a project. Whole projects stay on the computer's own screen. */
function offers(scan: SpaceReady, now: number): { row: PhoneSpaceItem; item: SpaceItem }[] {
  const caches = scan.caches.map((cache) => ({
    row: { id: `cache:${cache.id}`, kind: "cache" as const, name: cache.label, bytes: cache.bytes, lastUsedAt: null, blocked: cache.blocked, suggested: cache.routine && cache.blocked === null },
    item: { kind: "cache" as const, id: cache.id },
  }));
  const same = (name: string) => scan.projects.filter((project) => project.name === name).length > 1;
  const projects = scan.projects.filter((project) => project.parts.length > 0).map((project) => ({
    row: {
      id: `project:${project.id}`, kind: "project" as const, name: same(project.name) ? project.path.split("/").slice(-2).join("/") : project.name, bytes: project.parts.reduce((sum, part) => sum + part.bytes, 0), lastUsedAt: project.lastUsedAt,
      blocked: project.inUse && `In use by ${project.inUse}`, suggested: project.inUse === null && project.lastUsedAt !== null && now - project.lastUsedAt >= MONTH_DAYS * DAY_MS,
    },
    item: { kind: "parts" as const, id: project.id, parts: project.parts.map((part) => part.path) },
  })).map(({ row, item }) => ({
    row,
    // The scan may be days old by the time someone chooses. If the project was used since, it's left alone.
    item: row.suggested ? { ...item, minIdleDays: MONTH_DAYS } : item,
  }));
  return [...caches, ...projects].filter(({ row }) => row.bytes >= MIN_BYTES).sort((a, b) => b.row.bytes - a.row.bytes).slice(0, 200);
}

/** Both take minutes, so they run here and the phone asks how it's going. It can leave and come back. */
export function createSpace({ scan, clean, now = Date.now }: Engine) {
  let offered = new Map<string, SpaceItem>();
  let space: PhoneSpace = { state: "idle", since: null, problem: null, scan: null, result: null };

  function start(state: "scanning" | "cleaning", work: () => Promise<Partial<PhoneSpace>>): PhoneSpace {
    space = { ...space, state, since: now(), problem: null };
    void work().catch((): Partial<PhoneSpace> => ({ problem: "Something went wrong on the PC. Scan again." }))
      .then((change) => { space = { ...space, ...change, state: "idle", since: null }; });
    return space;
  }

  return {
    read: (): PhoneSpace => space,
    scan(): PhoneSpace {
      if (space.state !== "idle") return space;
      return start("scanning", async () => {
        const found = await scan();
        if (found.status !== "ready") return { problem: found.reason };
        const rows = offers(found, now());
        offered = new Map(rows.map(({ row, item }) => [row.id, item]));
        return { result: null, scan: { at: found.at, complete: found.complete, freeBytes: found.disk.freeBytes, totalBytes: found.disk.totalBytes, items: rows.map(({ row }) => row) } };
      });
    },
    /** Null when the phone was looking at an older scan. Its paths never come from the phone: only the last scan's own. */
    clean({ at, ids }: PhoneSpaceClean): PhoneSpace | null {
      const shown = space.scan;
      const chosen = [...new Set(ids)].map((id) => offered.get(id));
      if (space.state !== "idle" || !shown || shown.at !== at || !chosen.every((item) => item !== undefined)) return null;
      const names = new Map(shown.items.map((row) => [row.id, row.name]));
      return start("cleaning", async () => {
        const done = await clean({ target: null, items: chosen });
        if (done.status !== "done") {
          offered.clear();
          return { problem: done.reason, scan: null };
        }
        const results = done.results.map((result) => ({ ...result, row: `${result.kind === "cache" ? "cache" : "project"}:${result.id}` }));
        const gone = new Set(results.filter((result) => result.state === "cleaned").map((result) => result.row));
        gone.forEach((id) => offered.delete(id));
        return {
          scan: { ...shown, freeBytes: done.freeBytes, items: shown.items.filter((row) => !gone.has(row.id)) },
          result: {
            at: now(), freedBytes: results.reduce((sum, result) => sum + result.freedBytes, 0), cleaned: gone.size,
            skipped: results.filter((result) => result.state !== "cleaned").map((result) => ({ name: names.get(result.row) ?? "An item", reason: result.reason ?? "Couldn't finish" })),
          },
        };
      });
    },
  };
}
