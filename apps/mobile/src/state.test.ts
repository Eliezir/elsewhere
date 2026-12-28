import type { PhoneStatus } from "@vmc/shared/phone";
import { expect, it } from "vitest";
import { EMPTY, remember, showsNotification, stateOf, type Memory, type Reply } from "./state";

const now = 1_800_000_000_000;
const status: PhoneStatus = {
  version: 1, name: "pc", health: { cpu: 1, memUsedGb: 6, memTotalGb: 32, diskUsedGb: 86, diskTotalGb: 100, uptimeSeconds: 60 }, scanning: false, projects: null, sleep: null,
  agents: [{ tool: "claude", project: "atlas", idleSeconds: 5 }, { tool: "codex", project: "atlas", idleSeconds: 9 }, { tool: "codex", project: "old", idleSeconds: 900 }],
  idle: { state: "off", action: null, idleMinutes: null, secondsLeft: null }, phone: "away", can: [],
};
const on: Reply = { ok: true, status };
const away: Reply = { ok: false, kind: "away", message: "" };
const net = { internet: true, tailscale: true };
const state = (memory: Partial<Memory>, reply: Reply = away, n = net) => stateOf({ ...EMPTY, ...memory }, reply, n, now);

it("names the cause before blaming the PC", () => {
  expect(state({})).toBe("no-answer");
  expect(state({ sent: { action: "sleep", at: now } }, away, { internet: false, tailscale: true })).toBe("no-internet");
  expect(state({ wakeAt: now }, away, { internet: true, tailscale: false })).toBe("tailscale-off");
  expect(state({}, { ok: false, kind: "unpaired", message: "" })).toBe("problem");
});

it("only says asleep or off when this phone asked for it", () => {
  expect(state({ sent: { action: "sleep", at: now - 9e7 } })).toBe("asleep");
  expect(state({ sent: { action: "shutdown", at: now } })).toBe("off");
  expect(state({ sent: { action: "restart", at: now - 60_000 } })).toBe("restarting");
  expect(state({ sent: { action: "restart", at: now - 600_000 } })).toBe("no-answer");
});

it("gives up on a wake that never answered", () => {
  const sent = { action: "sleep" as const, at: now - 9e6 };
  expect(state({ sent, wakeAt: now - 10_000 })).toBe("waking");
  expect(state({ sent, wakeAt: now - 130_000 })).toBe("not-woken");
  expect(state({ sent, wakeAt: now - 3_600_000 })).toBe("asleep");
  expect(state({ sent, wakeAt: now }, on)).toBe("on");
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

it("shows the fixed notification away from home, with a way back after sleep", () => {
  const at = (place: Memory["place"]) => ({ ...EMPTY, place });
  expect(showsNotification("on", at("away"), "away")).toBe(true);
  expect(showsNotification("on", at(null), "away")).toBe(true);
  expect(showsNotification("on", at("home"), "away")).toBe(false);
  expect(showsNotification("on", at("home"), "always")).toBe(true);
  expect(showsNotification("on", at("away"), "never")).toBe(false);
  expect(showsNotification("asleep", at("home"), "away")).toBe(true);
  expect(showsNotification("no-answer", at("away"), "always")).toBe(false);
});

it("counts agents and lists each project once, worktrees included", () => {
  const agent = { tool: "claude" as const, idleSeconds: 5, icon: "a".repeat(16) };
  const reply = (agents: PhoneStatus["agents"]): Reply => ({ ok: true, status: { ...status, agents } });
  expect(remember(EMPTY, reply([{ ...agent, project: "fix-1", repo: "atlas", working: 2 }, { ...agent, project: "fix-2", repo: "atlas", working: 1 }, { ...agent, project: "notes", repo: null, icon: null, working: 1 }, { ...agent, project: "old", idleSeconds: 700, working: 0 }]), now))
    .toMatchObject({ agents: 4, projects: [{ name: "atlas", icon: "a".repeat(16) }, { name: "notes", icon: null }], quietSince: null });
  expect(remember(EMPTY, reply([{ ...agent, project: "a", idleSeconds: 900, working: 0 }, { ...agent, project: "b", idleSeconds: 700, working: 0 }]), now)).toMatchObject({ agents: 0, projects: [], quietSince: now - 700_000 });
  expect(remember(EMPTY, reply([]), now).quietSince).toBeNull();
});
