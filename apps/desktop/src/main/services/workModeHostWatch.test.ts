import { expect, it, vi } from "vitest";
import type { PcModeSelection, PcOperatingMode } from "@vmc/shared";
import { createWorkModeHostWatch } from "./workModeHostWatch";

function saved(mode: PcOperatingMode, selectedAtMs = 1): PcModeSelection {
  return { status: "ready", record: { version: 1, mode, selectedAtMs, source: "local-user-selection" } };
}

function fixture(selection: PcModeSelection = saved("work")) {
  let clock = 0;
  return {
    time: (value: number) => { clock = value; },
    nowMs: () => clock,
    readModeSelection: vi.fn(async () => selection),
    readWindowsIdleState: vi.fn(() => "idle"),
    listRunningWsl: vi.fn(async () => ""),
    readWindowsPowerRequests: vi.fn(async () => "DISPLAY:\nNone.\nSYSTEM:\nNone.\nAWAYMODE:\nNone."),
  };
}

it("cannot infer idle from quiet Windows and an empty WSL listing even after five minutes", async () => {
  const source = fixture();
  const watch = createWorkModeHostWatch(source);
  for (let time = 0; time <= 305_000; time += 5_000) {
    source.time(time);
    expect(await watch.sample()).toEqual({ status: "dry-run", mode: "work", windowsInput: "idle-or-locked",
      windowsPowerRequests: "no-requests-reported", wslListing: "empty-response", decision: "hold", reason: "windows-unverified",
      blockers: ["windows-workload-unverified", "wsl-workload-unverified"] });
  }
});

it("reflects local mode changes and gives Game precedence over other checks", async () => {
  const source = fixture();
  const watch = createWorkModeHostWatch(source);
  source.readWindowsIdleState.mockReturnValue("active");
  source.listRunningWsl.mockResolvedValue("Ubuntu\n");
  expect(await watch.sample()).toMatchObject({ mode: "work", reason: "windows-busy", wslListing: "reported-entries" });
  source.time(5000);
  source.readModeSelection.mockResolvedValue(saved("game", 2));
  expect(await watch.sample()).toMatchObject({ mode: "game", reason: "game-mode" });
  source.time(10000);
  source.readModeSelection.mockRejectedValue(new Error("missing access"));
  expect(await watch.sample()).toMatchObject({ mode: "unknown", reason: "work-mode-unverified" });
});

it("drops an outstanding collection at resume and stops accepting samples", async () => {
  const source = fixture();
  let finish!: (text: string) => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  source.listRunningWsl.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; entered(); }));
  const watch = createWorkModeHostWatch(source);
  const beforeResume = watch.sample();
  await started;
  watch.reset();
  finish("prior epoch");
  expect(await beforeResume).toBeNull();
  source.time(10_000);
  expect(await watch.sample()).toMatchObject({ mode: "work", wslListing: "empty-response" });
  watch.stop();
  expect(await watch.sample()).toBeNull();
});

it("does not freshen Windows input evidence after a long inventory read", async () => {
  const source = fixture();
  source.readWindowsIdleState.mockReturnValue("active");
  source.listRunningWsl.mockImplementationOnce(async () => {
    source.time(15_000);
    return "";
  });
  const watch = createWorkModeHostWatch(source);
  expect(await watch.sample()).toMatchObject({
    decision: "hold", windowsInput: "unknown", reason: "work-mode-unverified",
    blockers: ["mode-unverified", "snapshot-stale", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});

it("keeps the PC awake for claimed work even with idle input and no remote client", async () => {
  const source = fixture();
  const watch = createWorkModeHostWatch(source);
  source.readWindowsPowerRequests.mockResolvedValue("DISPLAY:\nNone.\nSYSTEM:\n[SERVICE] background-job\nAWAYMODE:\nNone.");
  expect(await watch.sample()).toMatchObject({ decision: "hold", windowsPowerRequests: "activity-requested", reason: "windows-busy" });
  source.readWindowsPowerRequests.mockRejectedValue(new Error("elevation unavailable"));
  source.time(5_000);
  expect(await watch.sample()).toMatchObject({ decision: "hold", windowsPowerRequests: "unavailable", reason: "windows-unverified" });
});

it("does not treat late power requests as fresh or eligible", async () => {
  const source = fixture();
  source.readWindowsPowerRequests.mockImplementationOnce(async () => {
    source.time(15_000);
    return "DISPLAY:\nNone.\nSYSTEM:\n[PROCESS] example\nAWAYMODE:\nNone.";
  });
  expect(await createWorkModeHostWatch(source).sample()).toMatchObject({
    decision: "hold", windowsPowerRequests: "unavailable", reason: "work-mode-unverified",
    blockers: ["mode-unverified", "snapshot-stale", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});
