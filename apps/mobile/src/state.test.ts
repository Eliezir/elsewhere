import type { PhoneStatus } from "@vmc/shared/phone";
import { expect, it } from "vitest";
import { EMPTY, goneKey, hiddenFrom, leavesAt, PARTS, shows, noticeOf, remember, secondsLeft, showsNotification, stateOf, tailscaleOn, type Memory, type Reply } from "./state";

const now = 1_800_000_000_000;
const status: PhoneStatus = {
  version: 1, name: "pc", health: { cpu: 1, memUsedGb: 6, memTotalGb: 32, diskUsedGb: 86, diskTotalGb: 100, uptimeSeconds: 60 }, scanning: false, projects: null, sleep: null, asks: [],
  agents: [{ tool: "claude", project: "atlas", idleSeconds: 5 }, { tool: "codex", project: "atlas", idleSeconds: 9 }, { tool: "codex", project: "old", idleSeconds: 900 }],
  idle: { state: "off", action: null, idleMinutes: null, secondsLeft: null }, phone: "away", can: [],
};
const on: Reply = { ok: true, status };
const away: Reply = { ok: false, kind: "away", message: "" };
const net = { internet: true, tailscale: true, mobile: false };
const state = (memory: Partial<Memory>, reply: Reply = away, n = net) => stateOf({ ...EMPTY, ...memory }, reply, n, now);

it("names the cause before blaming the PC", () => {
  expect(state({})).toBe("no-answer");
  expect(state({ sent: { action: "sleep", at: now - 60_000 } }, away, { ...net, internet: false })).toBe("no-internet");
  expect(state({ wakeAt: now }, away, { ...net, tailscale: false })).toBe("tailscale-off");
  expect(state({}, { ok: false, kind: "unpaired", message: "" })).toBe("problem");
});

it("only says asleep or off when this phone asked for it", () => {
  expect(state({ sent: { action: "sleep", at: now - 9e7 } })).toBe("asleep");
  expect(state({ sent: { action: "shutdown", at: now - 60_000 } })).toBe("off");
  expect(state({ sent: { action: "restart", at: now - 60_000 } })).toBe("restarting");
  expect(state({ sent: { action: "restart", at: now - 600_000 } })).toBe("no-answer");
});

it("takes silence for off when it was set to shut down once everything finished", () => {
  const idle = { state: "watching", action: "shutdown", idleMinutes: 10, secondsLeft: null, once: true } as const;
  const armed = remember(EMPTY, { ok: true, status: { ...status, idle } }, now);
  expect(armed.finish).toBe(true);
  expect(stateOf(armed, away, net, now + 3e7)).toBe("off");
  expect(stateOf(armed, away, { ...net, internet: false }, now)).toBe("no-internet");
  expect(stateOf({ ...armed, wakeAt: now }, away, net, now)).toBe("waking");
  // Put to sleep from here before everything finished.
  expect(stateOf({ ...armed, sent: { action: "sleep", at: now - 60_000, gone: true } }, away, net, now)).toBe("asleep");
  expect(remember(armed, on, now).finish).toBe(false);
  expect(remember(EMPTY, { ok: true, status: { ...status, idle: { ...idle, once: undefined } } }, now).finish).toBe(false);
});

it("gives up on a wake that never answered", () => {
  const sent = { action: "sleep" as const, at: now - 9e6 };
  expect(state({ sent, wakeAt: now - 10_000 })).toBe("waking");
  expect(state({ sent, wakeAt: now - 190_000 })).toBe("not-woken");
  expect(state({ sent, wakeAt: now - 3_600_000 })).toBe("asleep");
  expect(state({ sent: { ...sent, gone: true }, wakeAt: now }, on)).toBe("on");
});

it("keeps what the PC last said and forgets actions it came back from", () => {
  const sent = { action: "sleep" as const, at: now - 10_000 };
  const next = remember({ ...EMPTY, sent, wakeAt: now }, on, now);
  expect(next).toMatchObject({ name: "pc", seenAt: now, upSince: now - 60_000, working: ["atlas"], freeGb: 14, place: "away", wakeAt: null, sent });
  // An older server, which doesn't count agents or know repositories.
  expect(next).toMatchObject({ agents: 2, projects: [{ name: "atlas", icon: null }], quietSince: null });
  expect(remember(next, on, now + 120_000).sent).toBeNull();
  expect(remember({ ...next, sent: null }, away, now)).toMatchObject({ seenAt: now, sent: null });
  // It went quiet and answered again: it's back, not still going to sleep.
  const quiet = remember(next, away, now + 5_000);
  expect(quiet.sent).toEqual({ ...sent, gone: true });
  expect(remember(quiet, away, now + 6_000)).toBe(quiet);
  expect(remember(quiet, on, now + 20_000).sent).toBeNull();
});

it("counts down before a shutdown, and doesn't take a bad connection for the end", () => {
  const sent = { action: "shutdown" as const, at: now };
  const going = { ...EMPTY, upSince: now - 3_600_000, seenAt: now, sent };
  expect(leavesAt(sent)).toBe(now + 33_000);
  expect([secondsLeft(sent, now), secondsLeft(sent, now + 32_100), secondsLeft(sent, now + 40_000)]).toEqual([33, 1, 0]);
  expect(leavesAt({ ...sent, action: "sleep" })).toBe(now + 3_000);
  for (const reply of [on, away]) {
    const memory = remember(going, reply, now + 20_000);
    expect(memory.sent).toEqual(sent);
    expect(stateOf(memory, reply, net, now + 20_000)).toBe("leaving");
  }
  // Windows takes a while to close, and still answers.
  expect(stateOf(remember(going, { ok: true, status: { ...status, health: null } }, now + 50_000), on, net, now + 50_000)).toBe("leaving");
  const gone = remember(going, away, now + 40_000);
  expect(gone.sent).toEqual({ ...sent, gone: true });
  expect(stateOf(gone, away, net, now + 40_000)).toBe("off");
});

it("says so when the PC never went, but only if it was watched the whole time", () => {
  const up: Reply = { ok: true, status: { ...status, can: ["cancel"], health: { cpu: 1, memUsedGb: 6, memTotalGb: 32, diskUsedGb: 86, diskTotalGb: 100, uptimeSeconds: 72_000 } } };
  const sent = { action: "shutdown" as const, at: now };
  const late = now + 95_000;
  const stayed = remember({ ...EMPTY, sent, seenAt: late - 3_000 }, up, late);
  expect(stayed).toMatchObject({ sent: null, stayed: { action: "shutdown", at: late }, canCancel: true });
  expect(remember(stayed, up, late + 60_000).stayed).toEqual({ action: "shutdown", at: late });
  expect(remember(stayed, up, late + 700_000).stayed).toBeNull();
  // Hours without a check: it may have slept and come back.
  expect(remember({ ...EMPTY, sent, seenAt: now }, up, now + 9e6)).toMatchObject({ sent: null, stayed: null });
  // Started after the request: it came back.
  expect(remember({ ...EMPTY, sent, seenAt: late - 3_000 }, on, late)).toMatchObject({ sent: null, stayed: null });
});

it("shows the fixed notification away from home, with a way back after sleep", () => {
  const at = (place: Memory["place"]) => ({ ...EMPTY, place });
  expect(showsNotification("on", at("away"), "away")).toBe(true);
  expect(showsNotification("on", at(null), "away")).toBe(true);
  expect(showsNotification("on", at("home"), "away")).toBe(false);
  expect(showsNotification("on", at("home"), "always")).toBe(true);
  expect(showsNotification("on", at("away"), "never")).toBe(false);
  expect(showsNotification("asleep", at("home"), "away")).toBe(true);
  for (const state of ["leaving", "restarting", "off"] as const) expect([showsNotification(state, at("home"), "away"), showsNotification(state, at("home"), "never")]).toEqual([true, false]);
  expect(showsNotification("no-answer", at("away"), "always")).toBe(false);
});

it("notices that Tailscale is off, also on a carrier with the same kind of addresses", () => {
  expect(tailscaleOn("192.168.0.4", null, false)).toBe(false);
  expect(tailscaleOn("10.20.0.4", "100.70.1.2", true)).toBe(false);
  expect(tailscaleOn("100.70.1.2", "100.70.1.2", true)).toBe(true);
  expect(tailscaleOn("100.99.8.7", "100.70.1.2", true)).toBe(false);
  // Not known yet, or a new address after logging in again: better a missed "off" than a wrong one.
  expect(tailscaleOn("100.99.8.7", null, true)).toBe(true);
  expect(tailscaleOn("100.99.8.7", "100.70.1.2", false)).toBe(true);
});

it("says Tailscale is off when the notification would be up, and keeps the way back after a sleep", () => {
  const at = (place: Memory["place"]) => ({ ...EMPTY, place });
  expect(showsNotification("tailscale-off", at("away"), "away")).toBe(true);
  expect(showsNotification("tailscale-off", at("home"), "away")).toBe(false);
  expect(showsNotification("tailscale-off", at("home"), "away", true)).toBe(true);
  expect(showsNotification("tailscale-off", at("home"), "always")).toBe(true);
  expect(showsNotification("tailscale-off", at("away"), "never", true)).toBe(false);
  const sent = (action: "sleep" | "shutdown" | "restart", gone = true) => ({ sent: { action, at: now, gone }, wakeAt: null });
  expect(noticeOf("tailscale-off", sent("sleep"))).toBe("asleep");
  expect(noticeOf("tailscale-off", sent("shutdown"))).toBe("off");
  expect(noticeOf("tailscale-off", sent("restart"))).toBe("tailscale-off");
  expect(noticeOf("tailscale-off", { ...sent("sleep"), wakeAt: now })).toBe("tailscale-off");
  expect(noticeOf("tailscale-off", { sent: null, wakeAt: null })).toBe("tailscale-off");
  expect(noticeOf("on", sent("sleep"))).toBe("on");
  // The home helper can't be reached without Tailscale either.
  expect(noticeOf("tailscale-off", sent("sleep"), true)).toBe("tailscale-off");
  expect(noticeOf("asleep", sent("sleep"), true)).toBe("asleep");
});

it("counts agents and lists each project once, worktrees included", () => {
  const agent = { tool: "claude" as const, idleSeconds: 5, icon: "a".repeat(16) };
  const reply = (agents: PhoneStatus["agents"]): Reply => ({ ok: true, status: { ...status, agents } });
  expect(remember(EMPTY, reply([{ ...agent, project: "fix-1", repo: "atlas", working: 2 }, { ...agent, project: "fix-2", repo: "atlas", working: 1 }, { ...agent, project: "notes", repo: null, icon: null, working: 1 }, { ...agent, project: "old", idleSeconds: 700, working: 0 }]), now))
    .toMatchObject({ agents: 4, projects: [{ name: "atlas", icon: "a".repeat(16) }, { name: "notes", icon: null }], quietSince: null });
  expect(remember(EMPTY, reply([{ ...agent, project: "a", idleSeconds: 900, working: 0 }, { ...agent, project: "b", idleSeconds: 700, working: 0 }]), now)).toMatchObject({ agents: 0, projects: [], quietSince: now - 700_000 });
  expect(remember(EMPTY, reply([]), now).quietSince).toBeNull();
});

it("remembers what is hidden, and ignores what it doesn't know", () => {
  expect(hiddenFrom(JSON.stringify(["space", "agents", "old"]))).toEqual(["space", "agents"]);
  expect(hiddenFrom("{}")).toEqual([]);
});

it("shows a hidden part while it's about to turn the PC off", () => {
  const off = { state: "off", action: null, idleMinutes: null, secondsLeft: null } as const;
  const set = { state: "watching", action: "shutdown", idleMinutes: 10, secondsLeft: null } as const;
  const seen = (idle: Parameters<typeof shows>[2]) => PARTS.filter((part) => shows(part, PARTS, idle));
  expect(seen(off)).toEqual([]);
  expect(seen({ ...set, once: true })).toEqual(["finish"]);
  expect(seen(set)).toEqual(["idle"]);
  expect(PARTS.every((part) => shows(part, [], off))).toBe(true);
});

it("says once that the PC is gone, until it was on again or a wake failed", () => {
  const sent = { action: "sleep" as const, at: now, gone: true };
  const asleep = goneKey("asleep", { sent, wakeAt: null });
  expect(asleep).not.toBeNull();
  expect(goneKey("asleep", { sent: { ...sent, at: now + 1 }, wakeAt: null })).not.toBe(asleep);
  const failed = goneKey("not-woken", { sent, wakeAt: now + 5 });
  expect(failed).not.toBe(asleep);
  // A while after a failed wake it's simply asleep again, which isn't news.
  expect(goneKey("asleep", { sent, wakeAt: now + 5 })).toBe(failed);
  for (const state of ["on", "leaving", "waking", "tailscale-off"] as const) expect(goneKey(state, { sent, wakeAt: null })).toBeNull();
  // Without a request from this phone every shutdown has the same key, so an answer has to clear it.
  expect(remember({ ...EMPTY, toldGone: goneKey("off", EMPTY) }, on, now).toldGone).toBeNull();
});
