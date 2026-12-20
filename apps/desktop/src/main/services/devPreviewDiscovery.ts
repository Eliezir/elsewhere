import { DevPreviewCandidateSchema, type DevPreviewCandidate } from "@vmc/shared";

// Read only the selected host's IPv4 loopback-capable listeners, owned by the SSH
// user. Don't report argv; offer only recognized Electron renderer ports.
export const DEV_PREVIEW_SCRIPT = String.raw`
command -v ss >/dev/null && command -v curl >/dev/null || exit 2
uid=$(id -u)

# Headless renderers opt in using the exact package script documented in
# DEV-PREVIEW.md. Inspect only; never execute the repo's package script or Node.
headless_renderer() {
  command -v python3 >/dev/null || return 1
  repo=$(git -C "$2" rev-parse --show-toplevel 2>/dev/null) || return 1
  [ "$repo" = "$2" ] || return 1
  python3 -I -S - "$1" "$2" <<'ELSEWHERE_PYTHON'
import json
import os
from pathlib import Path
import re
import stat
import sys
from urllib.parse import unquote, urlsplit

pid, cwd = sys.argv[1:]
entry = "scripts/dev-renderer.ts"
proc = Path("/proc", pid)
root = Path(cwd)

def read_regular(path, cap, allow_proc=False):
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as stream:
        st = os.fstat(stream.fileno())
        if not stat.S_ISREG(st.st_mode) or (not allow_proc and st.st_size > cap):
            raise ValueError("not a bounded regular file")
        data = stream.read(cap + 1)
        if len(data) > cap:
            raise ValueError("file too large")
        return data

def local_tsx_file(raw, basename):
    p = Path(raw)
    if p.name != basename or not p.is_absolute():
        return None
    # Accept the local TSX package for npm or pnpm. No global launcher,
    # package borrowed from a different checkout, or differently named loader.
    real = p.resolve(strict=True)
    rel = real.relative_to(root).as_posix()
    pattern = r"node_modules/(?:\.pnpm/tsx@[^/]+/node_modules/)?tsx/dist/"
    if not re.fullmatch(pattern + re.escape(basename), rel):
        return None
    return real if real.is_file() else None

try:
    if Path(os.readlink(proc / "exe")).name != "node":
        sys.exit(1)
    argv = [part.decode() for part in read_regular(proc / "cmdline", 8192, True).rstrip(b"\0").split(b"\0")]
    if len(argv) < 6 or argv[1] != "--require" or argv[3] != "--import":
        sys.exit(1)
    if argv[5] not in (entry, str(root / entry)):
        sys.exit(1)
    preflight = local_tsx_file(argv[2], "preflight.cjs")
    url = urlsplit(argv[4])
    if url.scheme != "file" or url.netloc or url.query or url.fragment:
        sys.exit(1)
    loader = local_tsx_file(unquote(url.path), "loader.mjs")
    if not preflight or not loader or preflight.parent != loader.parent:
        sys.exit(1)
    script = root / entry
    if not script.is_file() or script.resolve(strict=True) != script:
        sys.exit(1)
    package = json.loads(read_regular(root / "package.json", 65_536))
    if not isinstance(package, dict):
        sys.exit(1)
    scripts = package.get("scripts")
    if not isinstance(scripts, dict) or scripts.get("dev:renderer") != "tsx " + entry:
        sys.exit(1)
    sections = ("dependencies", "devDependencies", "optionalDependencies")
    if not any(isinstance(package.get(k), dict) and isinstance(package[k].get("electron"), str)
               and package[k]["electron"].strip() for k in sections):
        sys.exit(1)
    if os.readlink(proc / "cwd") != cwd:
        sys.exit(1)
except (OSError, ValueError, UnicodeError, RuntimeError):
    sys.exit(1)
ELSEWHERE_PYTHON
}

printf '%s\n' 'ELSEWHERE_ELECTRON_PREVIEWS_V2'
listeners=$(ss -4 -ltnpH) || exit 2
printf '%s\n' "$listeners" |
  awk '$1 == "LISTEN" && ($4 ~ /^127\.0\.0\.1:[0-9]+$/ || $4 ~ /^0\.0\.0\.0:[0-9]+$/ || $4 ~ /^\*:[0-9]+$/) && match($0, /pid=[0-9]+/) {
    split($4, address, ":"); print address[2], substr($0, RSTART+4, RLENGTH-4)
  }' |
  sort -u | head -n 24 |
  while read -r port pid; do
    [ "$port" -ge 1 ] && [ "$port" -le 65535 ] && [ "$pid" -gt 0 ] || continue
    owner=$(awk '/^Uid:/ {print $2; exit}' "/proc/$pid/status" 2>/dev/null)
    [ "$owner" = "$uid" ] || continue
    entry=$(head -c 4096 "/proc/$pid/cmdline" 2>/dev/null | tr '\000' '\n' | sed -n '1,2p')
    cwd=$(readlink "/proc/$pid/cwd" 2>/dev/null) || continue
    case "$cwd" in /*) ;; *) continue ;; esac
    [ -d "$cwd" ] && git -C "$cwd" rev-parse --is-inside-work-tree >/dev/null 2>&1 || continue
    if ! printf '%s\n' "$entry" | grep -Eq '(^|/)electron-vite(\.js|/bin/electron-vite\.js)?$'; then
      headless_renderer "$pid" "$cwd" || continue
    fi
    curl --noproxy '*' --silent --fail --max-time 1 --max-filesize 524288 \
      "http://127.0.0.1:$port/@vite/client" | grep -Fq 'createHotContext' || continue
    encoded=$(printf '%s' "$cwd" | base64 -w0) || continue
    git_kind=unknown
    git_value=-
    # A symbolic HEAD is the running checkout's branch; a detached HEAD is
    # shown as its commit instead of guessing a ref from the directory name.
    head_ref=$(git -C "$cwd" symbolic-ref --quiet HEAD 2>/dev/null)
    case "$?" in
      0) case "$head_ref" in
           refs/heads/?*)
             ref_name=$(printf '%s' "$head_ref" | cut -c 12-)
             if [ "$(printf '%s' "$ref_name" | wc -c)" -le 512 ]; then
               ref_encoded=$(printf '%s' "$ref_name" | base64 -w0) &&
                 git_kind=branch && git_value=$ref_encoded
             fi
             ;;
         esac ;;
      1) commit=$(git -C "$cwd" rev-parse --verify --short=12 HEAD 2>/dev/null) &&
           git_kind=detached && git_value=$commit ;;
    esac
    printf '%s\t%s\t%s\t%s\t%s\n' "$port" "$pid" "$encoded" "$git_kind" "$git_value"
  done
`;

const MARKER = "ELSEWHERE_ELECTRON_PREVIEWS_V2";

function decodeField(encoded: string): string | null {
  if (!/^[\w+/]+={0,2}$/.test(encoded)) return null;
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  return Buffer.from(decoded).toString("base64") === encoded ? decoded : null;
}

export function parseDevPreviewList(output: string): DevPreviewCandidate[] | null {
  if (output.length > 200_000) return null;
  const [marker, ...lines] = output.trimEnd().split(/\r?\n/);
  if (marker !== MARKER) return null;
  const seen = new Set<number>();
  const candidates: DevPreviewCandidate[] = [];
  for (const line of lines.slice(0, 24)) {
    const [port, pid, encoded, kind, value, ...rest] = line.split("\t");
    if (!port || !pid || !encoded || !kind || !value || rest.length || !/^\d+$/.test(port) || !/^\d+$/.test(pid)) return null;
    const cwd = decodeField(encoded);
    if (!cwd || /[\r\n\0]/.test(cwd)) return null;
    let gitRef: DevPreviewCandidate["gitRef"];
    if (kind === "branch") {
      const name = decodeField(value);
      if (!name) return null;
      // Invalid display characters never enter the UI. The renderer identity
      // itself can still be shown, with an honest unknown Git ref.
      gitRef = name.length <= 512 && !/[\p{C}]/u.test(name) ? { kind, name } : { kind: "unknown" };
    } else if (kind === "detached") {
      gitRef = { kind, commit: value };
    } else if (kind === "unknown" && value === "-") {
      gitRef = { kind };
    } else {
      return null;
    }
    const parsed = DevPreviewCandidateSchema.safeParse({ port: Number(port), pid: Number(pid), cwd, gitRef });
    if (!parsed.success) return null;
    if (seen.has(parsed.data.port)) return null;
    seen.add(parsed.data.port);
    candidates.push(parsed.data);
  }
  return candidates.sort((a, b) => a.port - b.port);
}
