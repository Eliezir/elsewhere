import type { AutoSleepEvent, AutoSleepHold, AutoSleepSettings, AutoSleepStatus, PublishedSleep } from "@vmc/shared";

const POLL_MS = 30_000;
/** Checks further apart than this prove nothing about the time between them. */
const MAX_GAP_MS = 90_000;
export const WARNING_MS = 60_000;
const COUNTDOWN_POLL_MS = 3_000;
const PUBLISH_MS = 60_000;
/** The screen check starts a PowerShell, so it only runs near the end of the wait. */
const SCREEN_CHECK_MS = 5 * 60_000;
const IN_USE_MS = 60_000;
const WINDOWS_CPU_LIMIT = 0.15;
const WSL_CORES_LIMIT = 0.8;
const MAX_EVENTS = 20;

export interface WslActivity {
  agent: boolean;
  build: boolean;
  /** Average processor cores in use since the last check; null on the first one. */
  cores: number | null;
}

export interface AutoSleepSources {
  now(): number;
  mode(): Promise<"work" | "game" | "unknown">;
  inputIdleMs(): number;
  /** Share of the PC's processors in use since the last check, 0 to 1; null on the first one. */
  windowsCpu(): number | null;
  /** "stopped" when no WSL distribution runs. Must never start one. Throws when it can't tell. */
  wsl(): Promise<WslActivity | "stopped">;
  /** True while an app keeps the screen on: video, a call, a game. Throws when it can't tell. */
  screenHeld(): Promise<boolean>;
  warn(): void;
  /** Resolves once the PC is back, or with false when Windows refused. */
  sleep(): Promise<boolean>;
  publish(status: PublishedSleep): Promise<void>;
  saveEvents(events: readonly AutoSleepEvent[]): void;
  delay(ms: number): Promise<void>;
}

/** Runs on the Windows PC. Any doubt keeps it awake. */
export function createAutoSleep(sources: AutoSleepSources, initial: AutoSleepSettings, savedEvents: readonly AutoSleepEvent[] = []) {
  let settings = initial;
  let events = [...savedEvents].slice(0, MAX_EVENTS);
  let phase: PublishedSleep["phase"] = settings.mode === "off" ? "off" : "held";
  let hold: AutoSleepHold | null = settings.mode === "off" ? null : "unknown";
  let idleSince: number | null = null;
  let lastAt: number | null = null;
  let countdownEnds: number | null = null;
  let logged = false;
  let running = false;
  let epoch = 0;
  let published = { key: "", at: -Infinity };

  const idleMs = () => settings.idleMinutes * 60_000;

  function sleepInMs(): number | null {
    if (phase === "countdown" && countdownEnds !== null) return Math.max(0, countdownEnds - sources.now());
    if (phase !== "waiting" || idleSince === null) return null;
    return Math.max(0, idleSince + idleMs() - sources.now()) + WARNING_MS;
  }

  function record(event: AutoSleepEvent): void {
    events = [event, ...events].slice(0, MAX_EVENTS);
    sources.saveEvents(events);
  }

  async function publish(): Promise<void> {
    const key = [settings.mode, settings.idleMinutes, phase, hold, events[0]?.at].join();
    if (key === published.key && sources.now() - published.at < PUBLISH_MS) return;
    published = { key, at: sources.now() };
    await sources.publish({ version: 1, ...settings, phase, hold, sleepInMs: sleepInMs(), last: events[0] ?? null }).catch(() => undefined);
  }

  function restart(): void {
    epoch++;
    idleSince = null;
    lastAt = null;
    countdownEnds = null;
    logged = false;
    phase = settings.mode === "off" ? "off" : "held";
    hold = settings.mode === "off" ? null : "unknown";
  }

  /** Cheap checks first. `thorough` adds the screen check. */
  async function findHold(thorough: boolean): Promise<AutoSleepHold | null> {
    const cpu = sources.windowsCpu();
    if (await sources.mode() !== "work") return "not-work";
    if (sources.inputIdleMs() < IN_USE_MS) return "in-use";
    try {
      const wsl = await sources.wsl();
      if (wsl !== "stopped") {
        if (wsl.agent) return "agent";
        if (wsl.build) return "build";
        if (wsl.cores === null) return "unknown";
        if (wsl.cores >= WSL_CORES_LIMIT) return "wsl-busy";
      }
      if (cpu === null) return "unknown";
      if (cpu >= WINDOWS_CPU_LIMIT) return "windows-busy";
      return thorough && await sources.screenHeld() ? "screen" : null;
    } catch {
      return "unknown";
    }
  }

  async function countDown(at: number): Promise<void> {
    phase = "countdown";
    const started = sources.now();
    countdownEnds = started + WARNING_MS;
    sources.warn();
    await publish();
    const cancel = (reason: AutoSleepHold) => {
      restart();
      hold = reason;
      record({ kind: "cancelled", at: Date.now() });
    };
    while (sources.now() < started + WARNING_MS) {
      await sources.delay(COUNTDOWN_POLL_MS);
      if (epoch !== at) return;
      // Input since the warning, whatever the idle time was before it.
      if (sources.inputIdleMs() < sources.now() - started) return cancel("in-use");
    }
    const reason = await findHold(true);
    if (epoch !== at) return;
    if (reason !== null || sources.inputIdleMs() < WARNING_MS) return cancel(reason ?? "in-use");
    const asleepAt = Date.now();
    const slept = await sources.sleep().catch(() => false);
    restart();
    record(slept ? { kind: "slept", at: asleepAt, until: Date.now() } : { kind: "failed", at: asleepAt });
  }

  async function check(): Promise<void> {
    if (running || settings.mode === "off") return;
    running = true;
    const at = epoch;
    try {
      const nearEnd = idleSince !== null && sources.now() - idleSince >= idleMs() - SCREEN_CHECK_MS;
      const reason = await findHold(nearEnd).catch((): AutoSleepHold => "unknown");
      if (epoch !== at) return;
      const now = sources.now();
      if (lastAt !== null && now - lastAt > MAX_GAP_MS) idleSince = null;
      lastAt = now;
      hold = reason;
      if (reason !== null) {
        idleSince = null;
        logged = false;
        phase = "held";
      } else {
        // The last key press may be newer than the first quiet check.
        idleSince = Math.max(idleSince ?? now, now - sources.inputIdleMs());
        phase = "waiting";
        if (nearEnd && now - idleSince >= idleMs()) {
          if (settings.mode === "sleep") await countDown(at);
          else if (!logged) {
            logged = true;
            record({ kind: "would-sleep", at: Date.now() });
          }
        }
      }
      await publish();
    } finally {
      running = false;
    }
  }

  return {
    check,
    /** Windows is suspending or came back: nothing seen before counts any more. */
    reset: restart,
    async configure(next: AutoSleepSettings): Promise<void> {
      settings = next;
      restart();
      await publish();
    },
    status: (): AutoSleepStatus => ({ supported: true, ...settings, phase, hold, sleepInMs: sleepInMs(), events }),
    pollMs: POLL_MS,
  };
}
