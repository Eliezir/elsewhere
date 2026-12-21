import { describe, expect, it, vi } from "vitest";
import type { RgbPickTarget } from "@vmc/shared/rgb";
import { createOpenRgbControl } from "./openRgb";

const PATH = {
  executable: String.raw`C:\Program Files\OpenRGB\OpenRGB.exe`,
  off: String.raw`C:\User Folder\lights off.orp`,
  restore: String.raw`C:\User Folder\Work & Play.orp`,
};

function fixture(platform = "win32") {
  const pick = vi.fn(async (kind: RgbPickTarget) => PATH[kind] as string | null);
  const inspect = vi.fn<(path: string) => Promise<{ isFile(): boolean; isSymbolicLink(): boolean }>>(async () => ({ isFile: () => true, isSymbolicLink: () => false }));
  const canonical = vi.fn(async (path: string) => path);
  const run = vi.fn<(exe: string, args: readonly string[]) => Promise<void>>(async () => undefined);
  const rgb = createOpenRgbControl({ platform, pick, inspect, canonical, run });
  return { rgb, pick, inspect, canonical, run, async configure() {
    for (const kind of ["executable", "off", "restore"] as const) expect((await rgb.choose(kind)).status).toBe("updated");
  } };
}

describe("local OpenRGB settings control", () => {
  it("launches no executable before choosing both profiles and pressing a valid action", async () => {
    const f = fixture();
    await f.rgb.choose("executable");
    await f.rgb.choose("off");
    expect((await f.rgb.apply("off")).status).toBe("not-configured");
    await f.rgb.choose("restore");
    expect(f.run).not.toHaveBeenCalled();
    expect((await f.rgb.apply("--save-profile")).status).toBe("invalid-selection");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("requests the user-picked profiles as literal arguments and reports what was requested", async () => {
    const f = fixture();
    await f.configure();
    expect(await f.rgb.apply("off")).toMatchObject({ status: "requested", state: { lastRequest: "off" } });
    expect(await f.rgb.apply("restore")).toMatchObject({ status: "requested", state: { lastRequest: "restore" } });
    expect(f.run.mock.calls).toEqual([
      [PATH.executable, ["--profile", PATH.off]], [PATH.executable, ["--profile", PATH.restore]],
    ]);
  });

  it("refuses remote, alternate-data or renamed applications and reparse redirects", async () => {
    const f = fixture();
    for (const input of [String.raw`\\server\share\OpenRGB.exe`, PATH.executable + ":data", String.raw`C:\tools\other.exe`]) {
      f.pick.mockResolvedValueOnce(input);
      expect((await f.rgb.choose("executable")).status).toBe("invalid-selection");
    }
    f.canonical.mockResolvedValueOnce(String.raw`C:\redirect\OpenRGB.exe`);
    expect((await f.rgb.choose("executable")).status).toBe("invalid-selection");
    f.inspect.mockResolvedValueOnce({ isFile: () => true, isSymbolicLink: () => true });
    expect((await f.rgb.choose("executable")).status).toBe("invalid-selection");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("does not replace a selection on cancellation or accept one profile for both actions", async () => {
    const f = fixture();
    await f.rgb.choose("off");
    f.pick.mockResolvedValueOnce(null);
    expect((await f.rgb.choose("off")).status).toBe("cancelled");
    expect(f.rgb.get().configured.off).toBe(true);
    f.pick.mockResolvedValueOnce(PATH.off.toUpperCase());
    expect((await f.rgb.choose("restore")).status).toBe("invalid-selection");
    expect(f.rgb.get().configured.restore).toBe(false);
  });

  it("does not dispatch a second request or advance remembered status on failure", async () => {
    const f = fixture();
    await f.configure();
    f.run.mockRejectedValueOnce(new Error("driver or command failure"));
    const off = f.rgb.apply("off");
    expect((await f.rgb.apply("restore")).status).toBe("busy");
    expect(await off).toMatchObject({ status: "command-failed", state: { lastRequest: null } });
  });

  it("clearing during validation invalidates a request before it reaches OpenRGB", async () => {
    const f = fixture();
    await f.configure();
    const pending = f.rgb.apply("off");
    f.rgb.clear();
    expect((await pending).status).toBe("cancelled");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("can veto right at dispatch and never runs on non-Windows", async () => {
    const f = fixture();
    await f.configure();
    expect((await f.rgb.apply("off", () => false)).status).toBe("cancelled");
    const mac = fixture("darwin");
    expect((await mac.rgb.choose("executable")).status).toBe("unsupported");
    expect((await mac.rgb.apply("off")).status).toBe("unsupported");
    expect(f.run).not.toHaveBeenCalled();
    expect(mac.pick).not.toHaveBeenCalled();
    expect(mac.run).not.toHaveBeenCalled();
  });

  it("remembers chosen files and validates them again after a restart", async () => {
    let saved: unknown = null;
    const store = { load: async () => saved, save: vi.fn(async (selection: unknown) => { saved = selection; }) };
    const deps = {
      platform: "win32", pick: async (kind: RgbPickTarget) => PATH[kind] as string | null, store,
      inspect: async () => ({ isFile: () => true, isSymbolicLink: () => false }),
      canonical: async (path: string) => path, run: vi.fn(async () => undefined),
    };
    const first = createOpenRgbControl(deps);
    for (const kind of ["executable", "off", "restore"] as const) await first.choose(kind);
    expect(saved).toEqual(PATH);

    const restarted = createOpenRgbControl(deps);
    expect(restarted.get().configured).toEqual({ executable: false, off: false, restore: false });
    await restarted.restoreSaved();
    expect(restarted.get().configured).toEqual({ executable: true, off: true, restore: true });
    expect((await restarted.apply("off")).status).toBe("requested");

    first.clear();
    await vi.waitFor(() => expect(saved).toEqual({}));
  });

  it("drops saved files that moved, became links or are not OpenRGB files", async () => {
    const store = { load: async () => ({ executable: String.raw`C:\Tools\other.exe`, off: PATH.off, restore: PATH.restore }), save: async () => undefined };
    const rgb = createOpenRgbControl({
      platform: "win32", store, run: async () => undefined, canonical: async (path: string) => path,
      inspect: async (path: string) => ({ isFile: () => true, isSymbolicLink: () => path === PATH.restore }),
    });
    await rgb.restoreSaved();
    expect(rgb.get().configured).toEqual({ executable: false, off: true, restore: false });
  });
});
