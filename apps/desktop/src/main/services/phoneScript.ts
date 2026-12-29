import { createHash } from "node:crypto";
import type { PhoneControl } from "@vmc/shared";

const HEAD = `set -u
umask 077
D="$HOME/.vmc/phone"
U="$HOME/.config/systemd/user/elsewhere-phone.service"
fail() { echo "@@FAIL $1"; exit 0; }
S() { systemctl --user "$@"; }
export XDG_RUNTIME_DIR="\${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
`;

// "stopped" is installed but not running, for example because Tailscale is off.
// "old" means another version of Elsewhere installed the server.
const status = (server: string) => `if [ ! -f "$U" ]; then echo "@@STATE off"; elif S is-active --quiet elsewhere-phone; then echo "@@STATE on"; else echo "@@STATE stopped"; fi
[ ! -f "$U" ] || grep -q "^# server ${versionOf(server)}$" "$U" || echo "@@OLD"
`;
const versionOf = (server: string) => createHash("sha256").update(server.trimEnd()).digest("hex").slice(0, 16);

const FIND_NODE = `N=""
for n in "$HOME"/.nvm/versions/node/*/bin/node /usr/local/bin/node /usr/bin/node; do
  [ -x "$n" ] && [ "$("$n" -p 'Number(process.versions.node.split(".")[0]) >= 22' 2>/dev/null)" = true ] && N="$n"
done
[ -n "$N" ] || fail "Node.js 22 or newer isn't installed in WSL."
`;

/** Runs as a user service, so it comes back after WSL restarts. No administrator rights. */
export function phoneScript(action: PhoneControl["action"], server: string): string {
  const STATUS = status(server);
  switch (action) {
    case "status": return HEAD + STATUS;
    case "on": return `${HEAD}${FIND_NODE}command -v tailscale >/dev/null && tailscale ip -4 >/dev/null 2>&1 || fail "Tailscale isn't connected in WSL."
S show-environment >/dev/null 2>&1 || fail "WSL isn't running systemd, which keeps the phone server on."
# Without lingering, systemd stops the server when the last WSL session closes.
[ "$(loginctl show-user "$(id -u)" -p Linger --value 2>/dev/null)" = yes ] || loginctl --no-ask-password enable-linger >/dev/null 2>&1 || fail "WSL would stop the phone server when you log out. Run this in WSL, then try again: sudo loginctl enable-linger $(id -un)"
mkdir -p "$D" "$(dirname "$U")"
cat > "$D/server.mjs.new" <<'VMC_PHONE_SERVER'
${server.trimEnd()}
VMC_PHONE_SERVER
mv "$D/server.mjs.new" "$D/server.mjs"
cat > "$U" <<VMC_UNIT
# server ${versionOf(server)}
[Unit]
Description=Elsewhere phone server
StartLimitIntervalSec=0

[Service]
ExecStart="$N" "$D/server.mjs"
Restart=always
RestartSec=10
KillMode=process

[Install]
WantedBy=default.target
VMC_UNIT
S daemon-reload && S enable --quiet elsewhere-phone && S restart elsewhere-phone || fail "The phone server didn't start."
sleep 2
${STATUS}`;
    case "off": return `${HEAD}if [ -f "$U" ]; then S disable --now --quiet elsewhere-phone 2>/dev/null || fail "Couldn't stop the phone server, so paired phones may still reach the PC. Try again."; fi
rm -f "$U" "$D/server.mjs"
S daemon-reload
${STATUS}`;
    case "code": return `${HEAD}${FIND_NODE}[ -f "$D/server.mjs" ] || fail "Turn phone access on first."
"$N" "$D/server.mjs" pair --link | sed 's/^/@@LINK /'
${STATUS}`;
    case "unpair": return `${HEAD}${FIND_NODE}[ -f "$D/server.mjs" ] || fail "Turn phone access on first."
"$N" "$D/server.mjs" reset >/dev/null && S restart elsewhere-phone || fail "Couldn't unpair the phones."
sleep 2
${STATUS}`;
  }
}

export function parsePhone(output: string): { state: "on" | "off" | "stopped"; outdated: boolean; link: string | null } | { state: "failed"; message: string } | null {
  const failure = /^@@FAIL (.+)$/m.exec(output)?.[1];
  if (failure) return { state: "failed", message: failure };
  const state = /^@@STATE (on|off|stopped)$/m.exec(output)?.[1] as "on" | "off" | "stopped" | undefined;
  return state ? { state, outdated: /^@@OLD$/m.test(output), link: /^@@LINK (\S+)$/m.exec(output)?.[1] ?? null } : null;
}
