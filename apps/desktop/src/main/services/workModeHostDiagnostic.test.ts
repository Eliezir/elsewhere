import { expect, it, vi } from "vitest";
import { inspectWorkModeHost, parseModeRecord } from "./workModeHostDiagnostic";

function fixture() {
  return {
    platform: "win32",
    nowMs: () => 12,
    readModeRecord: vi.fn<() => Promise<string | null>>(async () => '{"version":1,"mode":"work"}'),
    readWindowsIdleState: vi.fn(() => "idle"),
    listRunningWsl: vi.fn(async () => ""),
  };
}

it("never treats old Work preference, idle input and an empty WSL listing as eligibility", async () => {
  const source = fixture();
  expect(await inspectWorkModeHost(source)).toEqual({
    status: "diagnostic", modeRecord: "work", windowsInput: "idle-or-locked",
    wslListing: "empty-response", holdReason: "work-mode-unverified",
  });
  expect(source.readWindowsIdleState).toHaveBeenCalledExactlyOnceWith(60);
});

it("uses a recorded Game declaration only as a veto", async () => {
  const source = fixture();
  source.readModeRecord.mockResolvedValue('{"version":1,"mode":"game"}');
  source.readWindowsIdleState.mockReturnValue("active");
  source.listRunningWsl.mockResolvedValue("Ubuntu\r\n");
  expect(await inspectWorkModeHost(source)).toEqual({
    status: "diagnostic", modeRecord: "game", windowsInput: "recent",
    wslListing: "reported-entries", holdReason: "game-mode",
  });
});

it("holds on missing capabilities and does not echo host details from adapters", async () => {
  const source = fixture();
  source.readModeRecord.mockRejectedValue(new Error("private file path"));
  source.readWindowsIdleState.mockImplementation(() => { throw Error("native details"); });
  source.listRunningWsl.mockRejectedValue(new Error("private distro details"));
  expect(await inspectWorkModeHost(source)).toEqual({
    status: "diagnostic", modeRecord: "unavailable", windowsInput: "unknown",
    wslListing: "unavailable", holdReason: "work-mode-unverified",
  });
});

it("does not touch any source on a non-Windows system", async () => {
  const source = { ...fixture(), platform: "darwin" };
  expect(await inspectWorkModeHost(source)).toEqual({ status: "unsupported" });
  expect(source.readModeRecord).not.toHaveBeenCalled();
  expect(source.readWindowsIdleState).not.toHaveBeenCalled();
  expect(source.listRunningWsl).not.toHaveBeenCalled();
});

it.each([
  [null, "missing"], ["", "invalid"], ['{"version":99,"mode":"work"}', "invalid"],
  ['{"version":1,"mode":"transitioning"}', "transitioning"], ['{"version":1,"mode":"unknown"}', "invalid"],
])("parses versioned mode records conservatively", (input, output) => {
  expect(parseModeRecord(input)).toBe(output);
});
