import { CLEANUP_CACHES, type CleanupCacheEstimate, type CleanupCacheId, type CleanupPreview, type VmTarget } from "@vmc/shared";
import { describeSshFailure, runSsh, type SshResult } from "./ssh";

const CACHE_IDS = Object.keys(CLEANUP_CACHES) as CleanupCacheId[];

export const CACHE_SCAN_FUNCTION = String.raw`
measure() {
  id="$1"
  parent="$HOME/$2"
  candidate="$parent/$3"
  if [ -L "$parent" ] || [ -L "$candidate" ]; then
    printf '@@CACHE %s skipped\n' "$id"; return
  fi
  for path in "$parent" "$candidate"; do
    if [ ! -e "$path" ]; then
      printf '@@CACHE %s missing\n' "$id"; return
    fi
    if [ ! -d "$path" ] || [ ! -r "$path" ] || [ ! -x "$path" ]; then
      printf '@@CACHE %s skipped\n' "$id"; return
    fi
  done
  # Refuse mount points between HOME and the cache or anywhere below it, including bind mounts.
  if ! awk -v home="$HOME" -v p="$candidate" '
    $5 == p || index($5, p "/") == 1 ||
      (index($5, home "/") == 1 && index(p, $5 "/") == 1) { found=1 }
    END { exit !(NR && !found) }
  ' /proc/self/mountinfo; then
    printf '@@CACHE %s skipped\n' "$id"; return
  fi
  # Never follow symlinks or cross filesystems. Keep complete measurements only.
  if size=$(LC_ALL=C du -s -x -B1 -- "$candidate" 2>/dev/null); then
    size=$(printf '%s\n' "$size" | cut -f1)
    # Directory mtime only: it does not establish when descendants were modified.
    if [ ! -L "$candidate" ] && modified=$(LC_ALL=C stat -c %Y -- "$candidate" 2>/dev/null); then
      printf '@@CACHE %s bytes %s modified %s\n' "$id" "$size" "$modified"
    else
      printf '@@CACHE %s bytes %s\n' "$id" "$size"
    fi
  else
    printf '@@CACHE %s skipped\n' "$id"
  fi
}
`;

export const WSL_HOME_GUARD = String.raw`
if ! grep -qi 'microsoft' /proc/sys/kernel/osrelease; then
  echo '@@CLEANUP unsupported'; exit 0
fi
case "$HOME" in
  /home/*) ;;
  *) echo '@@CLEANUP unsafe-home'; exit 0 ;;
esac
case "$HOME" in
  *[!a-zA-Z0-9_./-]*) echo '@@CLEANUP unsafe-home'; exit 0 ;;
esac
if [ ! -r "$HOME" ] || [ ! -x "$HOME" ] || [ "$(realpath -e -- "$HOME")" != "$HOME" ] ||
   [ "$(findmnt -n -o FSTYPE -T "$HOME")" != ext4 ]; then
  echo '@@CLEANUP unsafe-home'; exit 0
fi
`;

export const CLEANUP_PREVIEW_SCRIPT = WSL_HOME_GUARD + CACHE_SCAN_FUNCTION + CACHE_IDS.map((id) => {
  const [parent, leaf] = CLEANUP_CACHES[id].path.slice(2).split("/");
  return `measure '${id}' '${parent}' '${leaf}'\n`;
}).join("") + String.raw`
df -Pk -- "$HOME" 2>/dev/null | awk 'NR == 2 && $4 ~ /^[0-9]+$/ { print "@@FREE " $4 }'
echo '@@CLEANUP complete'
`;

export function interpretCleanupPreview(result: SshResult): CleanupPreview {
  if (result.code !== 0) return { status: "unavailable", reason: describeSshFailure(result) };
  const lines = result.stdout.split(/\r?\n/);
  if (lines.includes("@@CLEANUP unsupported")) {
    return { status: "unavailable", reason: "This check requires a Windows PC connected through WSL." };
  }
  if (lines.includes("@@CLEANUP unsafe-home")) {
    return { status: "unavailable", reason: "The check could not verify a standard WSL Linux home folder." };
  }
  if (lines.filter((line) => line === "@@CLEANUP complete").length === 1) {
    const caches: CleanupCacheEstimate[] = [];
    for (const id of CACHE_IDS) {
      const prefix = `@@CACHE ${id} `;
      const rows = lines.filter((line) => line.startsWith(prefix));
      if (rows.length !== 1) break;
      const value = rows[0]?.slice(prefix.length);
      if (value === "missing" || value === "skipped") {
        caches.push({ id, state: value });
        continue;
      }
      const measurement = /^bytes (\d+)(?: modified (\S+))?$/.exec(value ?? "");
      const bytes = Number(measurement?.[1]);
      if (!Number.isSafeInteger(bytes) || bytes < 0) break;
      const modifiedAtMs = /^-?\d+$/.test(measurement?.[2] ?? "") ? Number(measurement?.[2]) * 1000 : NaN;
      caches.push({ id, state: "measured", bytes, ...(Number.isSafeInteger(modifiedAtMs) && Math.abs(modifiedAtMs) <= 8.64e15 ? { modifiedAtMs } : {}) });
    }
    if (caches.length === CACHE_IDS.length) {
      const rows = lines.filter((line) => line.startsWith("@@FREE "));
      const freeBytes = Number(/^@@FREE (\d+)$/.exec(rows[0] ?? "")?.[1]) * 1024;
      return { status: "ready", caches, ...(rows.length === 1 && Number.isSafeInteger(freeBytes) ? { freeBytes } : {}) };
    }
  }
  return { status: "unavailable", reason: "The host did not return a complete cache scan." };
}

export async function getCleanupPreview(target: VmTarget, probe = runSsh): Promise<CleanupPreview> {
  return interpretCleanupPreview(await probe(target, CLEANUP_PREVIEW_SCRIPT, { timeout: 30000 }));
}
