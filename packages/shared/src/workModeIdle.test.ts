import { describe, expect, it } from "vitest";
import { evaluateWorkModeIdle, WORK_MODE_IDLE_MS, type WorkModeIdleDecision, type WorkModeIdleObservation } from "./workModeIdle";

type Track = WorkModeIdleDecision["tracking"];

function observation(nowMs: number, patch: Partial<WorkModeIdleObservation> = {}): WorkModeIdleObservation {
  return {
    epoch: "boot-1",
    nowMs,
    mode: { value: "work", sampledAtMs: nowMs, sinceMs: 0 },
    windows: { value: "idle", sampledAtMs: nowMs, sinceMs: 0 },
    wsl: { value: "idle", sampledAtMs: nowMs, sinceMs: 0 },
    ...patch,
  };
}

function runTo(nowMs: number): WorkModeIdleDecision {
  let tracking: Track = null;
  let decision = evaluateWorkModeIdle(tracking, observation(0));
  for (let t = 5_000; t <= nowMs; t += 5_000) {
    tracking = decision.tracking;
    decision = evaluateWorkModeIdle(tracking, observation(t));
  }
  return decision;
}

describe("Work Mode idle policy", () => {
  it("starts a full five-minute window even if all signals already report idle", () => {
    expect(evaluateWorkModeIdle(null, observation(900_000))).toMatchObject({
      status: "waiting", remainingMs: WORK_MODE_IDLE_MS,
    });
  });

  it("requires five minutes plus separately refreshed evidence before reporting eligibility", () => {
    expect(runTo(295_000)).toMatchObject({ status: "waiting", remainingMs: 5_000 });
    const candidate = runTo(300_000);
    expect(candidate.status).toBe("final-recheck-required");
    expect(evaluateWorkModeIdle(candidate.tracking, observation(300_000)).status).toBe("final-recheck-required");
    expect(evaluateWorkModeIdle(candidate.tracking, observation(301_000, {
      wsl: { value: "idle", sampledAtMs: 300_000, sinceMs: 0 },
    })).status).toBe("final-recheck-required");
    expect(evaluateWorkModeIdle(candidate.tracking, observation(301_000))).toEqual({ status: "sleep-eligible", tracking: null });
  });

  it.each([
    ["game-mode", observation(301_000, { mode: { value: "game", sampledAtMs: 301_000, sinceMs: 300_500 } })],
    ["work-mode-unverified", observation(301_000, { mode: { value: "unknown", sampledAtMs: 301_000, sinceMs: null } })],
    ["windows-busy", observation(301_000, { windows: { value: "busy", sampledAtMs: 301_000, sinceMs: 300_500 } })],
    ["windows-unverified", observation(301_000, { windows: { value: "unknown", sampledAtMs: 301_000, sinceMs: null } })],
    ["wsl-busy", observation(301_000, { wsl: { value: "busy", sampledAtMs: 301_000, sinceMs: 300_500 } })],
    ["wsl-unverified", observation(301_000, { wsl: { value: "idle", sampledAtMs: 285_000, sinceMs: 0 } })],
    ["wsl-unverified", observation(301_000, { wsl: { value: "idle", sampledAtMs: 301_000, sinceMs: null } })],
    ["windows-unverified", observation(301_000, { windows: { value: "idle", sampledAtMs: 301_001, sinceMs: 0 } })],
    ["invalid-clock", observation(299_000)],
  ] as const)("holds and discards the timer: %s", (reason, finalObservation) => {
    const candidate = runTo(300_000);
    expect(evaluateWorkModeIdle(candidate.tracking, finalObservation)).toEqual({ status: "hold", reason, tracking: null });
  });

  it("holds while local WSL work outlives the Mac connection, then starts a fresh window", () => {
    // No client/network field: only local workload and mode evidence drive the decision.
    const busy = evaluateWorkModeIdle(runTo(295_000).tracking, observation(300_000, {
      wsl: { value: "busy", sampledAtMs: 300_000, sinceMs: 299_000 },
    }));
    expect(busy).toEqual({ status: "hold", reason: "wsl-busy", tracking: null });
    expect(evaluateWorkModeIdle(busy.tracking, observation(305_000, {
      wsl: { value: "idle", sampledAtMs: 305_000, sinceMs: 304_000 },
    }))).toMatchObject({ status: "waiting", remainingMs: WORK_MODE_IDLE_MS });
  });

  it.each([
    observation(301_000, { epoch: "resume-1" }),
    observation(10, { epoch: "boot-2" }),
    observation(316_000),
    observation(301_000, { mode: { value: "work", sampledAtMs: 301_000, sinceMs: 300_500 } }),
    observation(301_000, { wsl: { value: "idle", sampledAtMs: 301_000, sinceMs: 300_500 } }),
  ])("restarts the full timer after a lifecycle break, observation gap, or renewed activity", (sample) => {
    expect(evaluateWorkModeIdle(runTo(300_000).tracking, sample)).toMatchObject({ status: "waiting", remainingMs: WORK_MODE_IDLE_MS });
  });
});
