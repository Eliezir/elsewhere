import { expect, it, vi } from "vitest";
import { createWorkModeIdleDryRun } from "./workModeIdleDryRun";
import type { WorkModeIdleObservation } from "./workModeIdle";

type HostSample = Omit<WorkModeIdleObservation, "nowMs">;

function idle(sampledAtMs: number): HostSample {
  return {
    epoch: "windows-session",
    mode: { value: "work", sampledAtMs, sinceMs: 0 },
    windows: { value: "idle", sampledAtMs, sinceMs: 0 },
    wsl: { value: "idle", sampledAtMs, sinceMs: 0 },
  };
}

it("reports eligibility only after a separate collection and has no action interface", async () => {
  let now = 0;
  const collect = vi.fn(async () => idle(now));
  const runner = createWorkModeIdleDryRun({ nowMs: () => now, collect });
  expect(Object.keys(runner)).toEqual(["sample", "reset", "stop"]);
  for (; now < 300_000; now += 5_000) {
    expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "waiting" } });
  }
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "final-recheck-required" } });
  now += 5_000;
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "sleep-eligible" } });
  expect(collect).toHaveBeenCalledTimes(62);
});

it("discards evidence returned after stop/reset and skips overlapping polls", async () => {
  let complete!: (host: HostSample) => void;
  const collect = vi.fn(() => new Promise<HostSample>((resolve) => { complete = resolve; }));
  const runner = createWorkModeIdleDryRun({ nowMs: () => 0, collect });
  const old = runner.sample();
  expect(await runner.sample()).toEqual({ status: "ignored" });
  runner.reset();
  complete(idle(0));
  expect(await old).toEqual({ status: "ignored" });

  const stopped = runner.sample();
  runner.stop();
  complete(idle(0));
  expect(await stopped).toEqual({ status: "ignored" });
  expect(await runner.sample()).toEqual({ status: "ignored" });
  expect(collect).toHaveBeenCalledTimes(2);
});

it("fails closed on slow reads and resets timing on collector failure", async () => {
  let now = 5_000;
  let sampled = now;
  const collect = vi.fn(async () => idle(sampled));
  const runner = createWorkModeIdleDryRun({ nowMs: () => now, collect });
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "waiting", remainingMs: 300_000 } });
  now = 10_000;
  sampled = now;
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "waiting", remainingMs: 295_000 } });
  collect.mockRejectedValueOnce(new Error("activity source unavailable"));
  expect(await runner.sample()).toEqual({ status: "unavailable" });
  now = 11_000;
  sampled = now;
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "waiting", remainingMs: 300_000 } });
  now = 30_000;
  expect(await runner.sample()).toMatchObject({ status: "evaluated", decision: { status: "hold" } });
});
