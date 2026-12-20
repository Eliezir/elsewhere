import { expect, it, vi } from "vitest";
import type { PcModeSelection } from "@vmc/shared";
import { createWorkModeReadinessCheck } from "./workModeReadiness";

const QUIET = "DISPLAY:\nNone.\nSYSTEM:\nNone.\nAWAYMODE:\nNone.\n";
function fixture() {
  return {
    platform: "win32",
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
  });
  expect(source.readWindowsIdleState).toHaveBeenCalledExactlyOnceWith(60);
});

it("reports a power request as busy without naming the requester", async () => {
  const source = fixture();
  source.listRunningWsl.mockResolvedValue("private distro");
  source.readWindowsPowerRequests.mockResolvedValue(QUIET.replace("SYSTEM:\nNone.", "SYSTEM:\n[PROCESS] private requester"));
  const value = await createWorkModeReadinessCheck(source)();
  expect(value).toMatchObject({ status: "checked", automaticSleep: "off", powerRequests: "activity-requested", wsl: "reported-entries", outcome: "activity-observed" });
  expect(JSON.stringify(value)).not.toContain("private");
});

it("never uses Game or missing activity coverage as permission", async () => {
  const source = fixture();
  source.readModeSelection.mockResolvedValue({ status: "ready", record: { version: 1, mode: "game", source: "local-user-selection", selectedAtMs: 11 } });
  source.listRunningWsl.mockRejectedValue(new Error("private path"));
  source.readWindowsPowerRequests.mockResolvedValue("unrecognized localized request data");
  expect(await createWorkModeReadinessCheck(source)()).toMatchObject({
    automaticSleep: "off", mode: "game", powerRequests: "unavailable", wsl: "unavailable", outcome: "game-mode",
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
