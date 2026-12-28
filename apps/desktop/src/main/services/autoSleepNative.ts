import { execFile } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { app, ipcMain, powerMonitor, powerSaveBlocker } from "electron";
import { AutoSleepEventSchema, AutoSleepSettingsSchema, IPC, type AutoSleepEvent, type AutoSleepSettings, type PcModeSelection } from "@vmc/shared";
import { isTrustedAppMainFrame } from "../trustedAppFrame";
import { createAutoSleep, type WslActivity } from "./autoSleep";
import { notifySleepWarning } from "./notifications";
import { listRunningWsl } from "./workModeHostNative";

const DEFAULTS: AutoSleepSettings = { mode: "off", idleMinutes: 20 };
const system32 = (...path: string[]) => join(process.env.SystemRoot ?? "C:/Windows", "System32", ...path);

// Idle dev servers and open SSH sessions don't count as work; writing agents, builds and processor use do.
const ACTIVITY_SCRIPT = `
if [ -n "$(find "$HOME/.claude/projects" "$HOME/.codex/sessions" -type f -mmin -2 2>/dev/null | head -n 1)" ]; then echo "@@AGENT"; fi
if pgrep -f 'vitest|playwright test|pnpm (run )?(build|test|e2e)|cargo build|tsc ' >/dev/null 2>&1; then echo "@@BUILD"; fi
echo "@@CPU $(awk '/^cpu /{ for (n = 2; n <= 9; n++) if (n != 5 && n != 6) t += $n; print t }' /proc/stat) $(cut -d' ' -f1 /proc/uptime)"
`;

const SCREEN_SCRIPT = `Add-Type -Namespace P -Name N -MemberDefinition '[DllImport("powrprof.dll")] public static extern uint CallNtPowerInformation(int l, IntPtr i, uint n, out uint o, uint s);'
$o = [uint32]0; if ([P.N]::CallNtPowerInformation(16, [IntPtr]::Zero, 0, [ref]$o, 4) -ne 0) { exit 1 }; "FLAGS $o"`;
const DISPLAY_REQUIRED = 2;

const SLEEP_SCRIPT = `Add-Type -AssemblyName System.Windows.Forms; if ([System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)) { "SLEPT" }`;

function run(file: string, args: string[], timeout: number, input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { windowsHide: true, timeout, maxBuffer: 64 * 1024, encoding: "utf8" }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

export const wslShell = (script: string) => run(system32("wsl.exe"), ["--exec", "sh", "-s"], 15_000, script);
const powershell = (script: string, timeout: number) =>
  run(system32("WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", script], timeout);
export const wslRunning = async () => (await listRunningWsl()).replace(/\0/g, "").trim() !== "";

export function parseWslActivity(output: string, previous: { busy: number; uptime: number } | null) {
  const match = /^@@CPU (\d+) ([\d.]+)\r?$/m.exec(output);
  if (!match) throw new Error("Incomplete WSL activity check");
  // Kernel counters are in hundredths of a second.
  const sample = { busy: Number(match[1]) / 100, uptime: Number(match[2]) };
  const elapsed = previous ? sample.uptime - previous.uptime : 0;
  const cores = previous && elapsed > 1 && sample.busy >= previous.busy ? (sample.busy - previous.busy) / elapsed : null;
  const activity: WslActivity = { agent: /^@@AGENT/m.test(output), build: /^@@BUILD/m.test(output), cores };
  return { sample, activity };
}

function createCpuReader() {
  let previous: { idle: number; total: number } | null = null;
  return (): number | null => {
    const now = { idle: 0, total: 0 };
    for (const { times } of cpus()) {
      now.idle += times.idle;
      now.total += times.user + times.nice + times.sys + times.idle + times.irq;
    }
    const before = previous;
    previous = now;
    const total = before ? now.total - before.total : 0;
    return before && total > 0 ? 1 - (now.idle - before.idle) / total : null;
  };
}

function readJson(file: string): unknown {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

function writeJson(file: string, value: unknown): void {
  try {
    writeFileSync(file + ".tmp", JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
    renameSync(file + ".tmp", file);
  } catch { /* The running copy still has it. */ }
}

/** Automatic sleep of this Windows PC. Off until the user turns it on here. */
export function registerAutoSleep(pcMode: { get(): Promise<PcModeSelection> }, userData: string): void {
  const settingsFile = join(userData, "auto-sleep.json");
  const eventsFile = join(userData, "auto-sleep-events.json");
  const settings = AutoSleepSettingsSchema.safeParse(readJson(settingsFile));
  const events = AutoSleepEventSchema.array().safeParse(readJson(eventsFile));
  let cpuBefore: { busy: number; uptime: number } | null = null;
  let keepAwake: number | null = null;
  let keepAwakeTimer: ReturnType<typeof setTimeout> | undefined;

  const runner = createAutoSleep({
    now: () => performance.now(),
    mode: async () => {
      const selection = await pcMode.get();
      return selection.status === "ready" ? selection.record?.mode ?? "unknown" : "unknown";
    },
    inputIdleMs: () => powerMonitor.getSystemIdleTime() * 1000,
    windowsCpu: createCpuReader(),
    wsl: async () => {
      if (!await wslRunning()) { cpuBefore = null; return "stopped"; }
      const { sample, activity } = parseWslActivity(await wslShell(ACTIVITY_SCRIPT), cpuBefore);
      cpuBefore = sample;
      return activity;
    },
    screenHeld: async () => {
      const flags = /FLAGS (\d+)/.exec(await powershell(SCREEN_SCRIPT, 15_000))?.[1];
      if (flags === undefined) throw new Error("No screen state");
      return (Number(flags) & DISPLAY_REQUIRED) !== 0;
    },
    warn: notifySleepWarning,
    // The call returns after the PC wakes, so it has no time limit.
    sleep: async () => (await powershell(SLEEP_SCRIPT, 0)).includes("SLEPT"),
    publish: async (status) => {
      if (!await wslRunning()) return;
      await wslShell(`mkdir -p "$HOME/.vmc" && cat > "$HOME/.vmc/auto-sleep.json.tmp" <<'ELSEWHERE'\n${JSON.stringify(status)}\nELSEWHERE\nmv "$HOME/.vmc/auto-sleep.json.tmp" "$HOME/.vmc/auto-sleep.json"\n`);
    },
    saveEvents: (list: readonly AutoSleepEvent[]) => writeJson(eventsFile, list),
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }, settings.success ? settings.data : DEFAULTS, events.success ? events.data : []);

  const supported = process.platform === "win32";
  const status = () => supported ? runner.status() : { supported: false };
  ipcMain.handle(IPC.autoSleepStatus, (event) => isTrustedAppMainFrame(event) ? status() : { supported: false });
  ipcMain.handle(IPC.autoSleepSet, async (event, input: unknown) => {
    if (!supported || !isTrustedAppMainFrame(event)) return { supported: false };
    const next = AutoSleepSettingsSchema.safeParse(input);
    if (next.success) {
      writeJson(settingsFile, next.data);
      await runner.configure(next.data);
      void runner.check();
    }
    return status();
  });
  if (!supported) return;

  const releaseAwake = () => {
    clearTimeout(keepAwakeTimer);
    if (keepAwake !== null) powerSaveBlocker.stop(keepAwake);
    keepAwake = null;
  };
  powerMonitor.on("suspend", () => runner.reset());
  powerMonitor.on("resume", () => {
    runner.reset();
    cpuBefore = null;
    releaseAwake();
    const current = runner.status();
    if (!current.supported || current.mode === "off") return;
    // Windows puts a PC woken over the network back to sleep after two minutes unless something asks it not to.
    keepAwake = powerSaveBlocker.start("prevent-app-suspension");
    keepAwakeTimer = setTimeout(releaseAwake, current.idleMinutes * 60_000);
    void runner.check();
  });
  const timer = setInterval(() => void runner.check(), runner.pollMs);
  void runner.check();
  app.on("will-quit", () => { clearInterval(timer); releaseAwake(); });
}
