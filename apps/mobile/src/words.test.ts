import { expect, it } from "vitest";
import { agentText, duration, idleText } from "./words";

const off = { state: "off" as const, action: null, idleMinutes: null, secondsLeft: null };
const sleep = { version: 1 as const, mode: "sleep" as const, idleMinutes: 20, phase: "waiting" as const, hold: null, sleepInMs: 300_000, last: null };

it("says what the PC will do next", () => {
  expect(idleText({ idle: { state: "counting-down", action: "shutdown", idleMinutes: 20, secondsLeft: 84 }, sleep })).toBe("Shuts down in 84 s");
  expect(idleText({ idle: { state: "watching", action: "sleep", idleMinutes: 20, secondsLeft: null }, sleep: null })).toBe("Sleeps after 20 min with WSL idle");
  expect(idleText({ idle: off, sleep })).toBe("Idle. Sleeps in about 5 min");
  expect(idleText({ idle: off, sleep: { ...sleep, hold: "agent" } })).toBe("Awake: an agent is working");
  expect(idleText({ idle: off, sleep: { ...sleep, mode: "log" } })).toBe("Idle. Automatic sleep is only logging");
  expect(idleText({ idle: off, sleep: null })).toBe("Stays on until you change it");
});

it("writes times in plain words", () => {
  expect([20, 600, 7200, 3 * 86_400].map(duration)).toEqual(["1 min", "10 min", "2 h", "3 days"]);
  expect([30, 600].map(agentText)).toEqual(["Working now", "Quiet for 10 min"]);
});
