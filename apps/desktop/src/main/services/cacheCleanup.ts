import { CLEANUP_CACHES, isCleanupCacheId, type CacheCleanOutcome, type CacheCleanResult, type CleanupCacheId, type VmTarget } from "@vmc/shared";
import { WSL_HOME_GUARD } from "./cleanupPreview";
import { describeSshFailure, runSsh, type SshResult } from "./ssh";

/** A process that writes to the cache right now. Cleaning under it could break an install, so that cache is skipped. */
const BUSY_PATTERN: Record<CleanupCacheId, string> = {
  // Only npm commands that read or write ~/.npm/_cacache. "npm run" and pnpm/yarn (own stores) don't.
  npm: "(^|/)npm(-cli\\.js)? (install|i|ci|add|update|up|upgrade|exec|x|dedupe|rebuild|cache|pack|publish)( |$)|(^|/)npx( |$)|npx-cli\\.js",
  pip: "(^|/)pip3?( |$)|-m pip( |$)",
  nodeGyp: "node-gyp",
};

const CLEAN_FUNCTION = String.raw`
clean() {
  id="$1"
  parent="$HOME/$2"
  candidate="$parent/$3"
  busy="$4"
  if [ -L "$parent" ] || [ -L "$candidate" ]; then
    printf '@@CLEAN %s skipped\n' "$id"; return
  fi
  for path in "$parent" "$candidate"; do
    if [ ! -e "$path" ]; then
      printf '@@CLEAN %s missing\n' "$id"; return
    fi
    if [ ! -d "$path" ] || [ ! -r "$path" ] || [ ! -w "$path" ] || [ ! -x "$path" ]; then
      printf '@@CLEAN %s skipped\n' "$id"; return
    fi
  done
  # Same rule as the preview: no mount point between HOME and the cache, or below it.
  if ! awk -v home="$HOME" -v p="$candidate" '
    $5 == p || index($5, p "/") == 1 ||
      (index($5, home "/") == 1 && index(p, $5 "/") == 1) { found=1 }
    END { exit !(NR && !found) }
  ' /proc/self/mountinfo; then
    printf '@@CLEAN %s skipped\n' "$id"; return
  fi
  if pgrep -u "$(id -u)" -f -- "$busy" >/dev/null 2>&1; then
    printf '@@CLEAN %s busy\n' "$id"; return
  fi
  before=$(LC_ALL=C du -s -x -B1 -- "$candidate" 2>/dev/null | cut -f1)
  # Remove what is inside the cache folder, never the folder itself. rm does not follow
  # symlinks and --one-file-system stops at other filesystems.
  if find "$candidate" -mindepth 1 -maxdepth 1 -xdev -exec rm -rf --one-file-system -- {} + 2>/dev/null; then
    after=$(LC_ALL=C du -s -x -B1 -- "$candidate" 2>/dev/null | cut -f1)
    case "$before$after" in
      *[!0-9]*|'') printf '@@CLEAN %s cleaned 0\n' "$id" ;;
      *) freed=$((before - after)); [ "$freed" -lt 0 ] && freed=0; printf '@@CLEAN %s cleaned %s\n' "$id" "$freed" ;;
    esac
  else
    printf '@@CLEAN %s failed\n' "$id"
  fi
}
`;

const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

/** Builds the cleanup script for the chosen caches only. Unknown ids are dropped. */
export function cacheCleanScript(ids: readonly unknown[]): { script: string; ids: CleanupCacheId[] } {
  const chosen = [...new Set(ids.filter(isCleanupCacheId))];
  const lines = chosen.map((id) => {
    const [parent, leaf] = CLEANUP_CACHES[id].path.slice(2).split("/");
    return `clean '${id}' '${parent}' '${leaf}' ${shellQuote(BUSY_PATTERN[id])}\n`;
  }).join("");
  const free = String.raw`df -Pk -- "$HOME" 2>/dev/null | awk 'NR == 2 && $4 ~ /^[0-9]+$/ { print "@@FREE " $4 }'
echo '@@CLEANUP complete'
`;
  return { script: WSL_HOME_GUARD + CLEAN_FUNCTION + lines + free, ids: chosen };
}

export function interpretCacheClean(result: SshResult, ids: readonly CleanupCacheId[]): CacheCleanResult {
  if (result.code !== 0) return { status: "unavailable", reason: describeSshFailure(result) };
  const lines = result.stdout.split(/\r?\n/);
  if (lines.includes("@@CLEANUP unsupported")) return { status: "unavailable", reason: "Cleanup requires a Windows PC connected through WSL." };
  if (lines.includes("@@CLEANUP unsafe-home")) return { status: "unavailable", reason: "Cleanup could not verify a standard WSL Linux home folder, so nothing was deleted." };
  const results: CacheCleanOutcome[] = ids.map((id) => {
    const rows = lines.filter((line) => line.startsWith(`@@CLEAN ${id} `));
    const value = rows.length === 1 ? rows[0]?.slice(`@@CLEAN ${id} `.length) : undefined;
    const cleaned = /^cleaned (\d+)$/.exec(value ?? "");
    if (cleaned) {
      const freedBytes = Number(cleaned[1]);
      return Number.isSafeInteger(freedBytes) ? { id, state: "cleaned", freedBytes } : { id, state: "failed" };
    }
    return value === "busy" || value === "missing" || value === "skipped" ? { id, state: value } : { id, state: "failed" };
  });
  const freeRow = lines.filter((line) => line.startsWith("@@FREE "));
  const freeBytes = Number(/^@@FREE (\d+)$/.exec(freeRow[0] ?? "")?.[1]) * 1024;
  const complete = lines.filter((line) => line === "@@CLEANUP complete").length === 1;
  return { status: "done", results: complete ? results : results.map((r) => r.state === "cleaned" ? r : { id: r.id, state: "failed" as const }),
    ...(freeRow.length === 1 && Number.isSafeInteger(freeBytes) ? { freeBytes } : {}) };
}

const running = new Set<string>();

/** Deletes the contents of the chosen WSL caches. Only ever called after the user confirms in the app. */
export async function cleanWslCaches(target: VmTarget, requested: readonly unknown[], probe = runSsh): Promise<CacheCleanResult> {
  const { script, ids } = cacheCleanScript(requested);
  if (ids.length === 0) return { status: "unavailable", reason: "Choose at least one cache to clean." };
  const key = `${target.user}@${target.host}`;
  if (running.has(key)) return { status: "unavailable", reason: "A cleanup is already running for this PC." };
  running.add(key);
  try {
    return interpretCacheClean(await probe(target, script, { timeout: 120_000 }), ids);
  } finally {
    running.delete(key);
  }
}
