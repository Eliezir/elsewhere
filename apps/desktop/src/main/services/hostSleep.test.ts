import type { PublishedSleep } from "@vmc/shared";
import { expect, it } from "vitest";
import { createHostSleepTracker, parseHostSleep } from "./hostSleep";

const status = (patch: Partial<PublishedSleep> = {}): PublishedSleep => ({
  version: 1, mode: "sleep", idleMinutes: 20, phase: "countdown", hold: null, sleepInMs: 60_000, last: null, ...patch,
});
const offline = async () => true;
const online = async () => false;

it("reads the PC's report and drops an old or broken one", () => {
  const text = (age: number, body = JSON.stringify(status())) => `LISTEN x\n@@BRANCHES\n12 main\n@@SLEEP\n${age}\n${body}`;
  expect(parseHostSleep(text(12))).toEqual({ status: status(), ageMs: 12_000 });
  expect(parseHostSleep(text(400))).toBeNull();
  expect(parseHostSleep(text(1, '{"version":9}'))).toBeNull();
  expect(parseHostSleep(text(1, "{oops}"))).toBeNull();
  expect(parseHostSleep("@@SLEEP\n")).toBeNull();
});

it("shows the countdown, then asleep once the PC goes quiet", async () => {
  const t = createHostSleepTracker();
  expect(t.answered({ status: status(), ageMs: 5_000 }, 100_000)).toEqual({ state: "soon", at: 155_000 });
  // A hiccup in the middle of the countdown is not sleep.
  expect(await t.silent(120_000, online)).toBeNull();
  expect(await t.silent(160_000, online)).toEqual({ state: "asleep", at: 155_000 });
  expect(await t.silent(9_000_000, online)).toEqual({ state: "asleep", at: 155_000 });
  expect(t.answered(null, 9_100_000)).toBeNull();
  expect(await t.silent(9_200_000, offline)).toBeNull();
});

it("says probably when this Mac missed the countdown", async () => {
  const t = createHostSleepTracker();
  t.answered({ status: status({ phase: "waiting", sleepInMs: 600_000 }), ageMs: 0 }, 0);
  expect(await t.silent(300_000, offline)).toBeNull();
  expect(await t.silent(700_000, online)).toBeNull();
  expect(await t.silent(700_000, offline)).toEqual({ state: "probably", at: null });
});

it("needs a full quiet wait after the last sign of work", async () => {
  const t = createHostSleepTracker();
  t.answered({ status: status({ phase: "held", hold: "agent", sleepInMs: null }), ageMs: 0 }, 0);
  expect(await t.silent(15 * 60_000, offline)).toBeNull();
  expect(await t.silent(25 * 60_000, offline)).toEqual({ state: "probably", at: null });
});

it("never claims sleep in Game mode, while only logging, or with no report", async () => {
  for (const patch of [{ phase: "held", hold: "not-work", sleepInMs: null }, { phase: "waiting", mode: "log" }] as const) {
    const t = createHostSleepTracker();
    t.answered({ status: status(patch), ageMs: 0 }, 0);
    expect(await t.silent(9_000_000, offline)).toBeNull();
  }
  expect(await createHostSleepTracker().silent(1, offline)).toBeNull();
});

it("knows about a sleep asked from this Mac, but not forever", async () => {
  const t = createHostSleepTracker();
  t.requested(1_000);
  expect(await t.silent(9_000, online)).toEqual({ state: "asleep", at: 1_000 });
  t.answered(null, 50_000);
  expect(await t.silent(60_000, online)).toBeNull();
  t.requested(100_000);
  t.answered(null, 200_000);
  expect(await t.silent(300_000, online)).toBeNull();
});
