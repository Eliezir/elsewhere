import { expect, it, vi } from "vitest";
import type { PcModeSelection } from "@vmc/shared";
import { createWorkModeReadinessCheck } from "./workModeReadiness";

const QUIET = "DISPLAY:\nNone.\nSYSTEM:\nNone.\nAWAYMODE:\nNone.\n";
function fixture() {
  return {
    platform: "win32",
    nowMs: vi.fn(() => 10),
    readModeSelection: vi.fn<() => Promise<PcModeSelection>>(async () => ({
      status: "ready", record: { version: 1, mode: "work", source: "local-user-selection", selectedAtMs: 10 },
    })),
    readWindowsIdleState: vi.fn(() => "idle"),
    listRunningWsl: vi.fn(async () => ""),
    readWindowsPowerRequests: vi.fn(async () => QUIET),
  };
}

it("shows incomplete coverage, not safe sleep, when inputs are quiet", async () => {
  const source = fixture();
  expect(await createWorkModeReadinessCheck(source)()).toEqual({
    status: "checked", automaticSleep: "off", input: "idle-or-locked", mode: "work",
    powerRequests: "no-requests-reported", wsl: "empty-response", outcome: "coverage-incomplete",
    blockers: ["windows-workload-unverified", "wsl-workload-unverified"],
  });
  expect(source.readWindowsIdleState).toHaveBeenCalledExactlyOnceWith(60);
});

it("reports a power request as busy without naming the requester", async () => {
  const source = fixture();
  source.listRunningWsl.mockResolvedValue("private distro");
  source.readWindowsPowerRequests.mockResolvedValue(QUIET.replace("SYSTEM:\nNone.", "SYSTEM:\n[PROCESS] private requester"));
  const value = await createWorkModeReadinessCheck(source)();
  expect(value).toMatchObject({ status: "checked", automaticSleep: "off", powerRequests: "activity-requested", wsl: "reported-entries", outcome: "activity-observed",
    blockers: ["windows-power-request", "windows-workload-unverified", "wsl-workload-unverified"],
  });
  expect(JSON.stringify(value)).not.toContain("private");
});

it("never uses Game or missing activity coverage as permission", async () => {
  const source = fixture();
  source.readModeSelection.mockResolvedValue({ status: "ready", record: { version: 1, mode: "game", source: "local-user-selection", selectedAtMs: 11 } });
  source.listRunningWsl.mockRejectedValue(new Error("private path"));
  source.readWindowsPowerRequests.mockResolvedValue("unrecognized localized request data");
  expect(await createWorkModeReadinessCheck(source)()).toMatchObject({
    automaticSleep: "off", mode: "game", powerRequests: "unavailable", wsl: "unavailable", outcome: "game-mode",
    blockers: ["game-mode", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});

it("shares concurrent work and performs a new check only on request", async () => {
  const source = fixture();
  const check = createWorkModeReadinessCheck(source);
  const first = check();
  expect(check()).toBe(first);
  expect(check()).toBe(first);
  await first;
  expect(source.readWindowsPowerRequests).toHaveBeenCalledTimes(1);
  await check();
  expect(source.readWindowsPowerRequests).toHaveBeenCalledTimes(2);
});

it("never reads any Windows adapter off-platform", async () => {
  const source = { ...fixture(), platform: "darwin" };
  expect(await createWorkModeReadinessCheck(source)()).toEqual({ status: "unsupported" });
  expect(source.readModeSelection).not.toHaveBeenCalled();
  expect(source.readWindowsPowerRequests).not.toHaveBeenCalled();
  expect(source.listRunningWsl).not.toHaveBeenCalled();
  expect(source.readWindowsIdleState).not.toHaveBeenCalled();
});

it("does not trust Work if the local selection was replaced during the native reads", async () => {
  const source = fixture();
  source.readModeSelection.mockResolvedValueOnce({
    status: "ready", record: { version: 1, mode: "work", source: "local-user-selection", selectedAtMs: 9 },
  });
  expect(await createWorkModeReadinessCheck(source)()).toMatchObject({
    mode: "unknown", automaticSleep: "off", outcome: "coverage-incomplete",
    blockers: ["mode-changed", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});

it("treats a new Game selection during a check as a veto", async () => {
  const source = fixture();
  source.readModeSelection.mockResolvedValueOnce({
    status: "ready", record: { version: 1, mode: "work", source: "local-user-selection", selectedAtMs: 9 },
  }).mockResolvedValueOnce({
    status: "ready", record: { version: 1, mode: "game", source: "local-user-selection", selectedAtMs: 10 },
  });
  expect(await createWorkModeReadinessCheck(source)()).toMatchObject({
    mode: "game", automaticSleep: "off", outcome: "game-mode",
    blockers: ["game-mode", "mode-changed", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});

it("does not reuse a saved Work state when the recheck fails", async () => {
  const source = fixture();
  source.readModeSelection.mockResolvedValueOnce({
    status: "ready", record: { version: 1, mode: "work", source: "local-user-selection", selectedAtMs: 9 },
  }).mockRejectedValueOnce(new Error("private record path"));
  const report = await createWorkModeReadinessCheck(source)();
  expect(report).toMatchObject({
    mode: "unknown", automaticSleep: "off",
    blockers: ["mode-unverified", "windows-workload-unverified", "wsl-workload-unverified"],
  });
  expect(JSON.stringify(report)).not.toContain("private");
});

it("excludes expired input and power details after a long WSL read", async () => {
  const source = fixture();
  source.readWindowsIdleState.mockReturnValue("active");
  source.readWindowsPowerRequests.mockResolvedValue(QUIET.replace("SYSTEM:\nNone.", "SYSTEM:\n[PROCESS] example"));
  source.listRunningWsl.mockImplementationOnce(async () => {
    source.nowMs.mockReturnValue(20_000);
    return "Ubuntu";
  });
  expect(await createWorkModeReadinessCheck(source)()).toMatchObject({
    outcome: "coverage-incomplete", mode: "unknown", input: "unknown", powerRequests: "unavailable", wsl: "unavailable",
    blockers: ["mode-unverified", "snapshot-stale", "windows-workload-unverified", "wsl-workload-unverified"],
  });
});
