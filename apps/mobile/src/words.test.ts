import { expect, it } from "vitest";
import { EMPTY } from "./state";
import { agentText, clock, duration, headline, idleText, leavingText, shortText, windowsSleep } from "./words";

const off = { state: "off" as const, action: null, idleMinutes: null, secondsLeft: null };
const sleep = { version: 1 as const, mode: "sleep" as const, idleMinutes: 20, phase: "waiting" as const, hold: null, sleepInMs: 300_000, last: null };

it("says what the PC will do next", () => {
  expect(idleText({ idle: { state: "counting-down", action: "shutdown", idleMinutes: 20, secondsLeft: 84 }, sleep })).toBe("Shuts down in 84 s");
  expect(idleText({ idle: { state: "watching", action: "sleep", idleMinutes: 20, secondsLeft: null }, sleep: null })).toBe("Sleeps after 20 minutes with WSL idle");
  expect(idleText({ idle: { state: "watching", action: "sleep", idleMinutes: 120, secondsLeft: null }, sleep: null })).toBe("Sleeps after 2 hours with WSL idle");
  expect(idleText({ idle: off, sleep })).toBe("Idle. Sleeps in about 5 min");
  expect(idleText({ idle: off, sleep: { ...sleep, hold: "agent" } })).toBe("Awake: an agent is working");
  expect(idleText({ idle: off, sleep: { ...sleep, mode: "log" } })).toBe("Idle. Automatic sleep is only logging");
  expect(idleText({ idle: off, sleep: null })).toBe("Stays on until you change it");
});

it("writes times in plain words", () => {
  expect([20, 600, 7200, 3 * 86_400].map(duration)).toEqual(["1 min", "10 min", "2 h", "3 days"]);
  expect([30, 600].map(agentText)).toEqual(["Working now", "Quiet for 10 min"]);
});

it("fits the state in one line for the widget", () => {
  const now = new Date(2026, 11, 27, 22, 10).getTime();
  const at = now - 29 * 60_000;
  const memory = { ...EMPTY, upSince: now - 3 * 3_600_000, seenAt: at };
  expect(shortText("on", memory, now)).toBe("For 3 h");
  expect(shortText("on", { ...memory, agents: 1 }, now)).toBe("For 3 h · 1 agent working");
  expect(shortText("on", { ...memory, stayed: { action: "shutdown", at } }, now)).toBe("It didn't shut down");
  const sent = { action: "shutdown" as const, at: now };
  expect([headline("leaving", { sent }), shortText("leaving", { ...memory, sent }, now)]).toEqual(["Shutting down.", "Within a minute"]);
  expect([headline("off", { sent }), headline("leaving", { sent: { ...sent, action: "sleep" } })]).toEqual(["Off.", "Going to sleep."]);
  expect([leavingText(sent, now + 9_000), leavingText(sent, now + 33_000)]).toEqual(["In 24 s", "Closing Windows"]);
  expect(shortText("asleep", { ...memory, sent: { action: "sleep", at } }, now)).toBe(`Since ${clock(at, now)}`);
  expect(shortText("no-answer", memory, now)).toBe(`Last seen ${clock(at, now)}`);
  expect(shortText("no-answer", EMPTY, now)).toBe("Not seen yet");
  expect(clock(now - 86_400_000, now)).not.toBe(clock(now, now));
});

it("says when Windows sleeps by itself, which the phone can't change", () => {
  const sleep = { version: 1, mode: "sleep", idleMinutes: 20, phase: "held", hold: "agent", sleepInMs: null, last: null } as const;
  expect(windowsSleep(sleep)).toBe("Windows puts it to sleep after 20 minutes");
  expect(windowsSleep({ ...sleep, mode: "log" })).toBeNull();
  expect(windowsSleep(null)).toBeNull();
});
