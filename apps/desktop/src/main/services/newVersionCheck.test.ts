import { expect, it, vi } from "vitest";
import { createVersionCheck, installerName, isNewer } from "./newVersionCheck";

it("compares versions as numbers", () => {
  expect([["v0.10.0", "0.9.9"], ["1.0.0", "0.9.0"], ["0.7.1", "0.7.0"]].map(([a, b]) => isNewer(a!, b!))).toEqual([true, true, true]);
  expect([["0.7.0", "0.7.0"], ["0.6.9", "0.7.0"], ["v0.8.0-beta", "0.7.0"], ["", "0.7.0"], ["0.8.0/../..", "0.7.0"]].map(([a, b]) => isNewer(a!, b!))).toEqual([false, false, false, false, false]);
});

it("tells about a new release once, and keeps it for Settings", async () => {
  let told = "";
  const tell = vi.fn(async (version: string) => { told = version; });
  const make = (current: string, answer: unknown) => createVersionCheck({ current: () => current, installer: (version) => installerName(version, "darwin", "arm64"), load: async () => answer, told: async () => told, tell });
  const check = make("0.7.0", { tag_name: "v0.8.0" });
  expect(check.found()).toBeNull();
  await check.look();
  await check.look();
  expect(tell.mock.calls).toEqual([["0.8.0", "0.7.0"]]);
  expect(check.found()).toEqual({ version: "0.8.0", url: "https://github.com/Eliezir/elsewhere/releases/tag/v0.8.0", download: null });
  for (const [current, answer] of [["0.0.0", { tag_name: "v0.8.0" }], ["0.8.0", { tag_name: "v0.8.0" }], ["0.7.0", null], ["0.7.0", { tag_name: 8 }]] as const) {
    const other = make(current, answer);
    await other.look();
    expect(other.found()).toBeNull();
  }
  expect(tell).toHaveBeenCalledOnce();
});

it("offers the installer for this computer only once the release has it", async () => {
  const found = async (platform: string, arch: string, assets: unknown) => {
    const check = createVersionCheck({ current: () => "0.7.0", installer: (version) => installerName(version, platform, arch), load: async () => ({ tag_name: "v0.8.0", assets }), told: async () => "0.8.0", tell: async () => undefined });
    await check.look();
    return check.found()?.download;
  };
  const uploaded = (name: string) => ({ name, state: "uploaded", browser_download_url: "https://example.com/other" });
  const all = [uploaded("Elsewhere-0.8.0-arm64.dmg"), uploaded("Elsewhere-0.8.0-x64.dmg"), uploaded("Elsewhere-0.8.0-x64.exe"), uploaded("Elsewhere-Android-0.6.0.apk")];
  const at = (name: string) => `https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/${name}`;
  expect(await found("darwin", "arm64", all)).toBe(at("Elsewhere-0.8.0-arm64.dmg"));
  expect(await found("darwin", "x64", all)).toBe(at("Elsewhere-0.8.0-x64.dmg"));
  expect(await found("win32", "arm64", all)).toBe(at("Elsewhere-0.8.0-x64.exe"));
  expect(await found("linux", "x64", all)).toBeNull();
  expect(await found("darwin", "arm64", [{ name: "Elsewhere-0.8.0-arm64.dmg", state: "starter" }, null])).toBeNull();
  expect(await found("darwin", "arm64", "nothing")).toBeNull();
});
