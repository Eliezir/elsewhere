import { SpaceCleanResultSchema, SpaceScanSchema, type SpaceCleanInput, type SpaceCleanResult, type SpaceScan, type SpaceTarget } from "@vmc/shared";
import ENGINE from "./spaceEngine.py?raw";
import { describeSshFailure, runLocal, runSsh, type SshResult } from "./ssh";

const SCAN_TIMEOUT_MS = 5 * 60_000;
const CLEAN_TIMEOUT_MS = 30 * 60_000;
/** No new item starts after this. What is left of the timeout is for finishing the current one. */
const CLEAN_SECONDS = 15 * 60;
const MARK = "@@SPACE ";

export type SpaceRunner = (target: SpaceTarget, script: string, timeout: number) => Promise<SshResult>;

export const runOn: SpaceRunner = (target, script, timeout) =>
  target === null ? runLocal("/bin/sh", ["-s"], { input: script, timeout, group: true }) : runSsh(target, script, { timeout });

export function spaceKey(target: SpaceTarget): string {
  return target === null ? "local" : JSON.stringify([target.host, target.user]);
}

/** The request goes as base64 and the program over stdin, so no name on disk reaches a shell. */
export function engineScript(request: unknown): string {
  const encoded = Buffer.from(JSON.stringify(request)).toString("base64");
  // The Mac's own python3 opens an installer window when the developer tools are missing.
  return `if [ "$(uname)" = Darwin ] && ! /usr/bin/xcode-select -p >/dev/null 2>&1; then echo '@@NOPYTHON'; exit 0; fi
command -v python3 >/dev/null 2>&1 || { echo '@@NOPYTHON'; exit 0; }
python3 -I - '${encoded}' <<'ELSEWHERE_ENGINE'
${ENGINE}
ELSEWHERE_ENGINE
`;
}

async function runEngine(target: SpaceTarget, request: unknown, timeout: number, run: SpaceRunner): Promise<{ data: unknown } | { reason: string }> {
  const result = await run(target, engineScript(request), timeout);
  if (result.stdout.includes("@@NOPYTHON")) return { reason: "Cleanup needs Python 3 on this computer." };
  const line = result.stdout.split("\n").find((row) => row.startsWith(MARK));
  if (result.code !== 0 || !line) return { reason: target === null || result.stderr.includes("Traceback") ? "The check stopped before it finished." : describeSshFailure(result) };
  try {
    return { data: JSON.parse(line.slice(MARK.length)) };
  } catch {
    return { reason: "The check didn't return a complete result." };
  }
}

const scans = new Map<string, Promise<SpaceScan>>();
const cleaning = new Set<string>();

export function scanSpace(target: SpaceTarget, quick = false, run = runOn): Promise<SpaceScan> {
  const key = `${spaceKey(target)}:${quick}`;
  const pending = scans.get(key);
  if (pending) return pending;
  const scan = runEngine(target, { op: "scan", quick }, SCAN_TIMEOUT_MS, run)
    .then((result): SpaceScan => {
      if ("reason" in result) return { status: "unavailable", reason: result.reason };
      const parsed = SpaceScanSchema.safeParse(result.data);
      return parsed.success ? parsed.data : { status: "unavailable", reason: "The check didn't return a complete result." };
    })
    .finally(() => scans.delete(key));
  scans.set(key, scan);
  return scan;
}

/** Deletes what the user confirmed or turned on as a routine. The engine checks every item again first. */
export async function cleanSpace({ target, items }: SpaceCleanInput, run = runOn): Promise<SpaceCleanResult> {
  const key = spaceKey(target);
  if (cleaning.has(key)) return { status: "unavailable", reason: "A cleanup is already running on this computer." };
  cleaning.add(key);
  try {
    const result = await runEngine(target, { op: "clean", items, seconds: CLEAN_SECONDS }, CLEAN_TIMEOUT_MS, run);
    if ("reason" in result) return { status: "unavailable", reason: `${result.reason} Scan again to see what was deleted.` };
    const parsed = SpaceCleanResultSchema.safeParse(result.data);
    return parsed.success ? parsed.data : { status: "unavailable", reason: "The result couldn't be read. Scan again to see what was deleted." };
  } finally {
    cleaning.delete(key);
  }
}
