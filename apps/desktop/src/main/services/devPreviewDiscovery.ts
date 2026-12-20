import { DevPreviewCandidateSchema, type DevPreviewCandidate } from "@vmc/shared";

// Read only the selected host's IPv4 loopback-capable listeners, owned by the SSH
// user. Don't report argv; offer only recognized electron-vite renderer ports.
export const DEV_PREVIEW_SCRIPT = String.raw`
command -v ss >/dev/null && command -v curl >/dev/null || exit 2
uid=$(id -u)
printf '%s\n' 'ELSEWHERE_ELECTRON_PREVIEWS_V1'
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
    printf '%s\n' "$entry" | grep -Eq '(^|/)electron-vite(\.js|/bin/electron-vite\.js)?$' || continue
    cwd=$(readlink "/proc/$pid/cwd" 2>/dev/null) || continue
    case "$cwd" in /*) ;; *) continue ;; esac
    [ -d "$cwd" ] && git -C "$cwd" rev-parse --is-inside-work-tree >/dev/null 2>&1 || continue
    curl --noproxy '*' --silent --fail --max-time 1 --max-filesize 524288 \
      "http://127.0.0.1:$port/@vite/client" | grep -Fq 'createHotContext' || continue
    encoded=$(printf '%s' "$cwd" | base64 -w0) || continue
    printf '%s\t%s\t%s\n' "$port" "$pid" "$encoded"
  done
`;

const MARKER = "ELSEWHERE_ELECTRON_PREVIEWS_V1";

export function parseDevPreviewList(output: string): DevPreviewCandidate[] | null {
  if (output.length > 200_000) return null;
  const [marker, ...lines] = output.trimEnd().split(/\r?\n/);
  if (marker !== MARKER) return null;
  const seen = new Set<number>();
  const candidates: DevPreviewCandidate[] = [];
  for (const line of lines.slice(0, 24)) {
    const [port, pid, encoded, ...rest] = line.split("\t");
    if (!port || !pid || !encoded || rest.length || !/^\d+$/.test(port) || !/^\d+$/.test(pid) ||
        !/^[\w+/]+={0,2}$/.test(encoded)) return null;
    const cwd = Buffer.from(encoded, "base64").toString("utf8");
    const parsed = DevPreviewCandidateSchema.safeParse({ port: Number(port), pid: Number(pid), cwd });
    if (!parsed.success || /[\r\n\0]/.test(cwd) || Buffer.from(cwd).toString("base64") !== encoded) return null;
    if (seen.has(parsed.data.port)) return null;
    seen.add(parsed.data.port);
    candidates.push(parsed.data);
  }
  return candidates.sort((a, b) => a.port - b.port);
}
