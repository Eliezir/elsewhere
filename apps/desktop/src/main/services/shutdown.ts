import type { IdleAction, ShutdownArm, ShutdownStatus, VmTarget } from "@vmc/shared";
import { describeSshFailure, runSsh } from "./ssh";

/** Checks this far apart mean the PC was asleep in between. */
const GAP_SECONDS = 300;

/**
 * Whether a T3 Code chat still has work to do, read from its database, read only. Exits with 0 when one does.
 * A chat that waits for an answer has nothing to do until it gets one. A command left running in the background counts for two hours,
 * because a forgotten dev server never ends.
 */
const T3_CHECK = String.raw`import os, sqlite3, sys
path = os.path.expanduser("~/.t3/userdata/statev2.sqlite")
if not os.path.exists(path): sys.exit(1)
try:
    db = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
    busy = db.execute("""SELECT EXISTS (
        SELECT 1 FROM orchestration_v2_projection_runs r WHERE r.status IN ('queued', 'preparing', 'starting', 'running', 'waiting')
        AND NOT EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests q WHERE q.thread_id = r.thread_id AND q.status = 'pending')
      ) OR EXISTS (
        SELECT 1 FROM orchestration_v2_projection_provider_threads WHERE json_array_length(payload_json, '$.pendingBackgroundTasks') > 0
        AND updated_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')
      )""").fetchone()[0]
except sqlite3.Error as error:
    print("Couldn't read T3 Code:", error, file=sys.stderr)
    sys.exit(2)
sys.exit(0 if busy else 1)
`;

/** With "once" it stops after one shutdown, also when someone called that off on the PC. */
export const WATCHER_SCRIPT = String.raw`D="$HOME/.vmc/shutdown"
IDLE_MIN="$1"
GRACE="$2"
ACTION="$3"
[ -n "$ACTION" ] || ACTION=shutdown
ONCE=0
[ "$4" = once ] && ONCE=1
POLL="$VMC_POLL"
[ -n "$POLL" ] || POLL=30
STEP=$POLL
[ "$STEP" -le 10 ] || STEP=10
GAP="$VMC_GAP"
[ -n "$GAP" ] || GAP=${GAP_SECONDS}
LOAD_LIMIT="$VMC_LOAD_LIMIT"
[ -n "$LOAD_LIMIT" ] || LOAD_LIMIT=0.8
PATTERN="$VMC_BUSY_PATTERN"
[ -n "$PATTERN" ] || PATTERN='vitest|playwright test|pnpm (run )?(build|test|e2e)|cargo build|tsc '
mkdir -p "$D"
echo $$ > "$D/pid"
cat > "$D/t3.py" <<'VMC_T3'
${T3_CHECK}VMC_T3
why=""
write_state() {
  printf 'state=%s\nidle_since=%s\nidle_min=%s\ngrace=%s\nends=%s\naction=%s\nonce=%s\nwhy=%s\n' "$1" "$2" "$IDLE_MIN" "$GRACE" "$3" "$ACTION" "$ONCE" "$why" > "$D/state"
}
busy() {
  why=agent
  if [ -n "$(find "$HOME/.claude/projects" "$HOME/.codex/sessions" -type f -mmin -1 2>/dev/null | head -n 1)" ]; then return 0; fi
  python3 -I "$D/t3.py" && return 0
  why=build
  pgrep -f "$PATTERN" >/dev/null 2>&1 && return 0
  why=load
  if [ -r /proc/loadavg ]; then
    awk -v limit="$LOAD_LIMIT" '{ exit !($1 >= limit) }' /proc/loadavg && return 0
  fi
  why=""
  return 1
}
finish() {
  [ "$ONCE" -eq 1 ] || return 0
  rm -f "$D/pid" "$D/state"
  exit 0
}
resume() {
  idle_since=""
  write_state watching 0 0
}
idle_since=""
last=$(date +%s)
write_state watching 0 0
while :; do
  now=$(date +%s)
  if [ $((now - last)) -gt "$GAP" ]; then
    finish
    idle_since=""
  fi
  last=$now
  if busy; then
    resume
  else
    [ -n "$idle_since" ] || idle_since=$now
    write_state watching "$idle_since" 0
    if [ $((now - idle_since)) -ge $((IDLE_MIN * 60)) ]; then
      write_state counting-down "$idle_since" $((now + GRACE))
      if [ "$ACTION" = shutdown ]; then
        if [ -n "$VMC_SHUTDOWN_CMD" ]; then
          sh -c "$VMC_SHUTDOWN_CMD"
        else
          if [ "$ONCE" -eq 1 ]; then REASON="everything has finished"; else REASON="nothing has run for $IDLE_MIN minutes"; fi
          /mnt/c/Windows/System32/shutdown.exe /s /t "$GRACE" /c "Elsewhere: $REASON. Shutting down in $GRACE seconds. Run shutdown /a to cancel."
        fi
      fi
      waited=0
      cancelled=0
      while [ "$waited" -lt "$GRACE" ]; do
        sleep "$STEP"
        waited=$((waited + STEP))
        if busy; then cancelled=1; break; fi
      done
      if [ "$cancelled" -eq 1 ]; then
        if [ "$ACTION" = shutdown ]; then
          if [ -n "$VMC_ABORT_CMD" ]; then sh -c "$VMC_ABORT_CMD"; else /mnt/c/Windows/System32/shutdown.exe /a; fi
        fi
        resume
        last=$(date +%s)
        continue
      fi
      if [ "$ACTION" = sleep ]; then
        if [ -n "$VMC_SLEEP_CMD" ]; then
          sh -c "$VMC_SLEEP_CMD"
        else
          /mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -Command 'Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)'
        fi
      else
        sleep $((POLL * 2))
      fi
      finish
      resume
      last=$(date +%s)
    fi
  fi
  sleep "$POLL"
done
`;

/** The process number alone isn't enough: after a restart another program can have it. */
const FIND_WATCHER = `D="$HOME/.vmc/shutdown"
watcher() {
  p=$(cat "$D/pid" 2>/dev/null) && [ -n "$p" ] && ps -o args= -p "$p" 2>/dev/null | grep -q 'shutdown/watch.sh'
}
`;

export const STATUS_SCRIPT = `${FIND_WATCHER}echo "@@NOW $(date +%s)"
if watcher; then
  echo "@@ALIVE 1"
  cat "$D/state" 2>/dev/null
else
  echo "@@ALIVE 0"
fi
`;

export const DISARM_SCRIPT = `${FIND_WATCHER}if watcher; then kill "$p" 2>/dev/null; fi
/mnt/c/Windows/System32/shutdown.exe /a >/dev/null 2>&1
rm -f "$D/pid" "$D/state"
${STATUS_SCRIPT}`;

const startWatcher = (args: string) => `cat > "$D/watch.sh" <<'VMC_WATCHER'
${WATCHER_SCRIPT}VMC_WATCHER
if command -v setsid >/dev/null 2>&1; then
  setsid nohup sh "$D/watch.sh" ${args} >"$D/log" 2>&1 </dev/null &
else
  nohup sh "$D/watch.sh" ${args} >"$D/log" 2>&1 </dev/null &
fi
`;

/**
 * Brings "sleep when idle" back after a restart ended its watcher. Turning it off deletes the state, so only one that was on comes back.
 * An idle shutdown stays off: whoever turned the PC on again wants to use it.
 */
export const RESTORE_SCRIPT = `${FIND_WATCHER}number() { sed -n "s/^$1=\\([0-9][0-9]*\\)$/\\1/p" "$D/state"; }
if ! watcher && grep -qx 'action=sleep' "$D/state" 2>/dev/null && grep -qx 'once=0' "$D/state"; then
  idle=$(number idle_min)
  grace=$(number grace)
  if [ -n "$idle" ] && [ -n "$grace" ]; then
${startWatcher('"$idle" "$grace" sleep')}    sleep 2
  fi
fi
${STATUS_SCRIPT}`;

export function buildArmScript(input: Pick<ShutdownArm, "idleMinutes" | "graceSeconds" | "once"> & { action?: IdleAction }): string {
  const action: IdleAction = input.action === "sleep" ? "sleep" : "shutdown";
  const idle = Math.trunc(input.idleMinutes);
  const grace = Math.trunc(input.graceSeconds);
  if (!Number.isFinite(idle) || !Number.isFinite(grace)) throw new Error("Invalid shutdown settings");
  const once = input.once ? " once" : "";
  return `${FIND_WATCHER}mkdir -p "$D"
if watcher; then
  kill "$p" 2>/dev/null
  # Windows already has the shutdown the old watcher asked for, and would carry on without it.
  if grep -q '^state=counting-down' "$D/state" 2>/dev/null; then /mnt/c/Windows/System32/shutdown.exe /a >/dev/null 2>&1; fi
fi
${startWatcher(`${idle} ${grace} ${action}${once}`)}sleep 2
${STATUS_SCRIPT}`;
}

function field(output: string, key: string): string | null {
  const match = new RegExp(`^${key}=(.*)$`, "m").exec(output);
  return match?.[1] ?? null;
}

function numberField(output: string, key: string): number | null {
  const value = field(output, key);
  if (value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const OFF: Omit<ShutdownStatus, "reachable" | "error"> = { state: "off", action: null, idleMinutes: null, graceSeconds: null, idleForMinutes: null, secondsLeft: null, once: false, waitsFor: null };

export function parseShutdownStatus(output: string): Omit<ShutdownStatus, "reachable" | "error"> {
  const now = Number(/^@@NOW (\d+)/m.exec(output)?.[1] ?? 0);
  if (!/^@@ALIVE 1/m.test(output)) return OFF;
  const state = field(output, "state") === "counting-down" ? "counting-down" : "watching";
  const idleSince = numberField(output, "idle_since") ?? 0;
  const ends = numberField(output, "ends") ?? 0;
  const why = field(output, "why");
  return {
    state,
    action: field(output, "action") === "sleep" ? "sleep" : "shutdown",
    idleMinutes: numberField(output, "idle_min"),
    graceSeconds: numberField(output, "grace"),
    idleForMinutes: idleSince > 0 && now > 0 ? Math.max(0, Math.floor((now - idleSince) / 60)) : 0,
    secondsLeft: state === "counting-down" && ends > 0 && now > 0 ? Math.max(0, ends - now) : null,
    once: field(output, "once") === "1",
    waitsFor: why === "agent" || why === "build" || why === "load" ? why : null,
  };
}

async function run(target: VmTarget, script: string): Promise<ShutdownStatus> {
  const result = await runSsh(target, script, { timeout: 30000 });
  if (result.code !== 0) return { reachable: false, error: describeSshFailure(result), ...OFF };
  return { reachable: true, error: null, ...parseShutdownStatus(result.stdout) };
}

export const getShutdownStatus = (target: VmTarget) => run(target, STATUS_SCRIPT);
export const armShutdown = (target: VmTarget, input: Pick<ShutdownArm, "idleMinutes" | "graceSeconds" | "action" | "once">) => run(target, buildArmScript(input));
export const disarmShutdown = (target: VmTarget) => run(target, DISARM_SCRIPT);
