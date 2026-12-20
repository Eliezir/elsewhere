import { describe, expect, it, vi } from "vitest";
import type { WorkModeIdleObservation } from "./workModeIdle";
import { createWorkModeSuspend, type SuspendGuard } from "./workModeSuspend";

function fixture(guard?: SuspendGuard) {
  let now = 0;
  let mode: WorkModeIdleObservation["mode"]["value"] = "work";
  let wsl: WorkModeIdleObservation["wsl"]["value"] = "idle";
  const watch = createWorkModeSuspend({
    nowMs: () => now,
    collect: async () => ({
      epoch: "test",
      mode: { value: mode, sampledAtMs: now, sinceMs: 0 },
      windows: { value: "idle", sampledAtMs: now, sinceMs: 0 },
      wsl: { value: wsl, sampledAtMs: now, sinceMs: wsl === "idle" ? 0 : null },
    }),
  }, guard);
  return {
    ...watch,
    at: (ms: number) => { now = ms; },
    game: () => { mode = "game"; },
    workInWsl: () => { wsl = "busy"; },
    async countdown() {
      for (now = 0; now < 300_000; now += 5_000) await watch.sample();
      expect(await watch.sample()).toMatchObject({ status: "observed", decision: { status: "final-recheck-required" } });
      now += 5_000;
    },
  };
}

describe("Work Mode suspend gate", () => {
  it("does not arm without an adapter", async () => {
    const f = fixture();
    await f.countdown();
    expect(await f.sample()).toEqual({ status: "not-armed" });
  });

  it("requires a fresh final recheck and consumes a single action", async () => {
    const guard = vi.fn<SuspendGuard>(async (_evidence, eligible) => {
      expect(eligible()).toBe(true);
      expect(eligible()).toBe(false);
      return "requested";
    });
    const f = fixture(guard);
    await f.countdown();
    expect(guard).not.toHaveBeenCalled();
    expect(await f.sample()).toEqual({ status: "requested" });
    f.reset();
    expect(await f.sample()).toEqual({ status: "ignored" });
    expect(guard).toHaveBeenCalledTimes(1);
  });

  it.each(["busy WSL", "Game Mode"] as const)("vetoes %s in the final sample", async (activity) => {
    const guard = vi.fn<SuspendGuard>();
    const f = fixture(guard);
    await f.countdown();
    if (activity === "busy WSL") f.workInWsl();
    else f.game();
    expect(await f.sample()).toMatchObject({ status: "observed", decision: { status: "hold" } });
    expect(guard).not.toHaveBeenCalled();
  });

  it.each(["reset", "stop", "stale"] as const)("vetoes %s at the host action boundary", async (event) => {
    const guard = vi.fn<SuspendGuard>(async (_evidence, eligible) => {
      if (event === "stale") f.at(320_001);
      else f[event]();
      expect(eligible()).toBe(false);
      return "vetoed";
    });
    const f = fixture(guard);
    await f.countdown();
    expect(await f.sample()).toEqual({ status: "vetoed" });
  });

  it("disarms after an ambiguous adapter failure", async () => {
    const f = fixture(async () => { throw Error("native result unavailable"); });
    await f.countdown();
    expect(await f.sample()).toEqual({ status: "failed" });
    expect(await f.sample()).toEqual({ status: "ignored" });
  });
});
