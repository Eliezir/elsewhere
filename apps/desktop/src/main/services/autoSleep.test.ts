import type { PublishedSleep } from "@vmc/shared";
import { expect, it, vi } from "vitest";
import { createAutoSleep, type AutoSleepSources, type WslActivity } from "./autoSleep";

const quiet: WslActivity = { agent: false, build: false, cores: 0.1 };

function pc(mode: "log" | "sleep" = "sleep", idleMinutes = 20) {
  let clock = 1_000_000;
  let lastInput = clock;
  const state = {
    operating: "work" as "work" | "game" | "unknown", wsl: quiet as WslActivity | "stopped" | Error, cpu: 0.02, screen: false as boolean | Error,
  };
  const published: PublishedSleep[] = [];
  let duringCountdown: ((elapsed: number) => void) | null = null;
  const sources = {
    now: () => clock,
    mode: async () => state.operating,
    inputIdleMs: () => clock - lastInput,
    windowsCpu: () => state.cpu,
    wsl: async () => { if (state.wsl instanceof Error) throw state.wsl; return state.wsl; },
    screenHeld: vi.fn(async () => { if (state.screen instanceof Error) throw state.screen; return state.screen; }),
    warn: vi.fn(),
    sleep: vi.fn(async () => true),
    publish: async (status: PublishedSleep) => { published.push(status); },
    saveEvents: vi.fn(),
    delay: async (ms: number) => { clock += ms; duringCountdown?.(ms); },
  } satisfies AutoSleepSources;
  const runner = createAutoSleep(sources, { mode, idleMinutes });
  return {
    state, sources, runner, published,
    touch: () => { lastInput = clock; },
    onCountdown: (run: () => void) => { duringCountdown = run; },
    skip: (ms: number) => { clock += ms; },
    async minutes(count: number) {
      for (let i = 0; i < count * 2; i++) { clock += 30_000; await runner.check(); }
    },
    kinds: () => { const s = runner.status(); return s.supported ? s.events.map((event) => event.kind) : []; },
  };
}

it("sleeps after the idle time and a warning, then starts over", async () => {
  const p = pc();
  await p.minutes(19);
  expect(p.sources.warn).not.toHaveBeenCalled();
  await p.minutes(3);
  expect(p.sources.warn).toHaveBeenCalledOnce();
  expect(p.sources.sleep).toHaveBeenCalledOnce();
  expect(p.published.find((s) => s.phase === "countdown")).toMatchObject({ sleepInMs: 60_000, mode: "sleep" });
  await p.minutes(15);
  expect(p.sources.sleep).toHaveBeenCalledOnce();
  expect(p.kinds()).toEqual(["slept"]);
});

it("only records it in log mode, once per idle stretch", async () => {
  const p = pc("log");
  await p.minutes(60);
  expect(p.kinds()).toEqual(["would-sleep"]);
  expect(p.sources.sleep).not.toHaveBeenCalled();
  expect(p.sources.warn).not.toHaveBeenCalled();
  p.touch();
  await p.minutes(30);
  expect(p.kinds()).toEqual(["would-sleep", "would-sleep"]);
});

it.each([
  ["game mode", (p: ReturnType<typeof pc>) => { p.state.operating = "game"; }, "not-work"],
  ["no chosen mode", (p: ReturnType<typeof pc>) => { p.state.operating = "unknown"; }, "not-work"],
  ["a working agent", (p: ReturnType<typeof pc>) => { p.state.wsl = { ...quiet, agent: true }; }, "agent"],
  ["a build", (p: ReturnType<typeof pc>) => { p.state.wsl = { ...quiet, build: true }; }, "build"],
  ["load in WSL", (p: ReturnType<typeof pc>) => { p.state.wsl = { ...quiet, cores: 2 }; }, "wsl-busy"],
  ["an unreadable WSL", (p: ReturnType<typeof pc>) => { p.state.wsl = new Error("timeout"); }, "unknown"],
  ["load on Windows", (p: ReturnType<typeof pc>) => { p.state.cpu = 0.4; }, "windows-busy"],
])("stays awake with %s", async (_name, change, hold) => {
  const p = pc();
  change(p);
  await p.minutes(60);
  expect(p.sources.sleep).not.toHaveBeenCalled();
  expect(p.runner.status()).toMatchObject({ phase: "held", hold });
});

it("stays awake while an app keeps the screen on, or when that can't be read", async () => {
  for (const screen of [true, new Error("no answer")]) {
    const p = pc();
    p.state.screen = screen;
    await p.minutes(60);
    expect(p.sources.sleep).not.toHaveBeenCalled();
    expect(p.sources.screenHeld).toHaveBeenCalled();
  }
});

it("sleeps with WSL stopped", async () => {
  const p = pc();
  p.state.wsl = "stopped";
  await p.minutes(22);
  expect(p.sources.sleep).toHaveBeenCalledOnce();
});

it("restarts the wait after any activity", async () => {
  const p = pc();
  await p.minutes(15);
  p.state.wsl = { ...quiet, agent: true };
  await p.minutes(1);
  p.state.wsl = quiet;
  await p.minutes(19);
  expect(p.sources.warn).not.toHaveBeenCalled();
  p.touch();
  await p.minutes(19);
  expect(p.sources.warn).not.toHaveBeenCalled();
});

it("cancels when someone touches the PC during the warning", async () => {
  const p = pc();
  p.onCountdown(() => p.touch());
  await p.minutes(22);
  expect(p.sources.warn).toHaveBeenCalledOnce();
  expect(p.sources.sleep).not.toHaveBeenCalled();
  expect(p.kinds()).toEqual(["cancelled"]);
});

it("cancels when work starts during the warning", async () => {
  const p = pc();
  p.onCountdown(() => { p.state.wsl = { ...quiet, build: true }; });
  await p.minutes(22);
  expect(p.sources.sleep).not.toHaveBeenCalled();
  expect(p.runner.status()).toMatchObject({ hold: "build" });
});

it("stops the countdown when automatic sleep is turned off", async () => {
  const p = pc();
  p.onCountdown(() => { void p.runner.configure({ mode: "off", idleMinutes: 20 }); });
  await p.minutes(22);
  expect(p.sources.sleep).not.toHaveBeenCalled();
  expect(p.runner.status()).toMatchObject({ phase: "off" });
});

it("does not count time it did not watch", async () => {
  const p = pc();
  await p.minutes(10);
  p.skip(60 * 60_000);
  await p.minutes(15);
  expect(p.sources.warn).not.toHaveBeenCalled();
  p.runner.reset();
  await p.minutes(15);
  expect(p.sources.warn).not.toHaveBeenCalled();
});

it("tries again only after a full wait when Windows refuses", async () => {
  const p = pc();
  p.sources.sleep.mockResolvedValue(false);
  await p.minutes(35);
  expect(p.sources.sleep).toHaveBeenCalledOnce();
  expect(p.kinds()).toEqual(["failed"]);
});
