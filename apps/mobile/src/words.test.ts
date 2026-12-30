import { expect, it } from "vitest";
import { EMPTY } from "./state";
import { agentLine, agentText, askLine, clock, duration, headline, idleText, leavingText, shortText, waitingFirst, waitsText, windowsSleep } from "./words";

const off = { state: "off" as const, action: null, idleMinutes: null, secondsLeft: null };
const sleep = { version: 1 as const, mode: "sleep" as const, idleMinutes: 20, phase: "waiting" as const, hold: null, sleepInMs: 300_000, last: null };

it("says what the PC will do next", () => {
  expect(idleText({ idle: { state: "counting-down", action: "shutdown", idleMinutes: 20, secondsLeft: 84 }, sleep })).toBe("Shuts down in 84 s");
  expect(idleText({ idle: { state: "watching", action: "sleep", idleMinutes: 20, secondsLeft: null }, sleep: null })).toBe("Sleeps after 20 minutes with WSL idle");
  expect(idleText({ idle: { state: "watching", action: "sleep", idleMinutes: 120, secondsLeft: null }, sleep: null })).toBe("Sleeps after 2 hours with WSL idle");
  const finish = { state: "watching", action: "shutdown", idleMinutes: 10, secondsLeft: null, once: true, waitsFor: null, idleForMinutes: 4 } as const;
  expect(idleText({ idle: finish, sleep })).toBe("Shuts down when everything finishes");
  expect([waitsText(finish), waitsText({ ...finish, idleForMinutes: 12 }), waitsText({ ...finish, waitsFor: "agent" })]).toEqual(["Nothing is running. About 6 min left", "Nothing is running. About 1 min left", "Waiting for an agent to finish"]);
  expect(idleText({ idle: off, sleep })).toBe("Idle. Sleeps in about 5 min");
  expect(idleText({ idle: off, sleep: { ...sleep, hold: "agent" } })).toBe("Awake: an agent is working");
  expect(idleText({ idle: off, sleep: { ...sleep, mode: "log" } })).toBe("Idle. Automatic sleep is only logging");
  expect(idleText({ idle: off, sleep: null })).toBe("Stays on until you change it");
});

it("writes times in plain words", () => {
  expect([20, 600, 7200, 3 * 86_400].map(duration)).toEqual(["1 min", "10 min", "2 h", "3 days"]);
  expect([30, 600].map(agentText)).toEqual(["Working now", "Quiet for 10 min"]);
});

it("says who asks, and since when", () => {
  const ask = { link: "", title: "Export", question: "Which name?", more: 0, project: "atlas", icon: null, at: 0 };
  expect([askLine(ask, 720_000), askLine({ ...ask, more: 1, project: "" }, 0), askLine({ ...ask, more: 2 }, 7_200_000)]).toEqual(["atlas · 12 min", "Export · 1 min · 1 more question", "atlas · 2 h · 2 more questions"]);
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

it("says what an agent is doing, and first of all that it's waiting for you", () => {
  const chat = (state: "working" | "waiting" | "quiet", title: string) => ({ link: `https://app.t3.codes/threads/a/${title}`, title, state });
  const agent = { tool: "claude" as const, project: "atlas-fix", repo: "atlas", idleSeconds: 5, working: 1 };
  expect(agentLine(agent)).toBe("Claude is working in atlas-fix");
  expect(agentLine({ ...agent, project: "atlas", working: 3 })).toBe("3 Claude agents");
  expect(agentLine({ ...agent, idleSeconds: 600, chats: [chat("quiet", "a")] })).toBe("Claude · Quiet for 10 min in atlas-fix");
  expect(agentLine({ ...agent, idleSeconds: 600, chats: [chat("working", "a"), chat("waiting", "b")] })).toBe("Claude waits for your answer in atlas-fix");
  expect(agentLine({ ...agent, chats: [chat("waiting", "a"), chat("waiting", "b")] })).toBe("2 chats wait for your answer in atlas-fix");
  expect(waitingFirst([chat("working", "a"), chat("quiet", "b"), chat("waiting", "c")]).map(({ title }) => title)).toEqual(["c", "a", "b"]);
});
