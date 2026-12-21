import { describe, expect, it, vi } from "vitest";
import { createOpenRgbControl } from "./openRgb";
import { OpenRgbServerFailure } from "./openRgbServer";

function fixture(platform = "win32", names = ["Boot", "off", "warm orange"]) {
  const list = vi.fn(async () => [...names]);
  const load = vi.fn(async (name: string) => names.includes(name));
  const rgb = createOpenRgbControl({ platform, list, load });
  return { rgb, list, load, names, async configure() {
    expect((await rgb.choose("off", "off")).status).toBe("updated");
    expect((await rgb.choose("restore", "warm orange")).status).toBe("updated");
  } };
}

describe("local OpenRGB control", () => {
  it("lists the profiles saved in OpenRGB and loads nothing before both are picked", async () => {
    const f = fixture();
    expect(await f.rgb.refresh()).toMatchObject({ server: "ready", profiles: ["Boot", "off", "warm orange"], configured: false });
    await f.rgb.choose("off", "off");
    expect((await f.rgb.apply("off")).status).toBe("not-configured");
    expect((await f.rgb.apply("--save-profile")).status).toBe("invalid-selection");
    expect(f.load).not.toHaveBeenCalled();
  });

  it("loads the picked profile by name for each action", async () => {
    const f = fixture();
    await f.configure();
    expect(await f.rgb.apply("off")).toMatchObject({ status: "requested", state: { lastRequest: "off" } });
    expect(await f.rgb.apply("restore")).toMatchObject({ status: "requested", state: { lastRequest: "restore" } });
    expect(f.load.mock.calls).toEqual([["off"], ["warm orange"]]);
  });

  it("only accepts names OpenRGB has, and never the same profile for both actions", async () => {
    const f = fixture();
    expect((await f.rgb.choose("off", "made up")).status).toBe("invalid-selection");
    expect((await f.rgb.choose("off", "bad\nname")).status).toBe("invalid-selection");
    expect((await f.rgb.choose("executable", "off")).status).toBe("invalid-selection");
    await f.rgb.choose("off", "off");
    expect((await f.rgb.choose("restore", "off")).status).toBe("invalid-selection");
    expect(f.rgb.get().selected).toEqual({ off: "off", restore: null });
  });

  it("reports a renamed profile instead of loading something else", async () => {
    const f = fixture();
    await f.configure();
    f.load.mockResolvedValueOnce(false);
    expect(await f.rgb.apply("off")).toMatchObject({ status: "invalid-selection", state: { lastRequest: null } });
  });

  it("reports OpenRGB being closed or too old", async () => {
    const f = fixture();
    await f.configure();
    f.load.mockRejectedValueOnce(new OpenRgbServerFailure("unreachable"));
    expect(await f.rgb.apply("off")).toMatchObject({ status: "server-unavailable", state: { server: "unreachable" } });
    f.list.mockRejectedValueOnce(new OpenRgbServerFailure("unsupported"));
    expect(await f.rgb.refresh()).toMatchObject({ server: "unsupported", profiles: [] });
    f.list.mockRejectedValueOnce(new OpenRgbServerFailure("unreachable"));
    expect((await f.rgb.choose("off", "Boot")).status).toBe("server-unavailable");
    expect(f.rgb.get().selected.off).toBe("off");
  });

  it("runs one action at a time and lets Clear cancel an action in flight", async () => {
    const f = fixture();
    await f.configure();
    let finish!: (value: boolean) => void;
    f.load.mockImplementationOnce(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const off = f.rgb.apply("off");
    expect((await f.rgb.apply("restore")).status).toBe("busy");
    f.rgb.clear();
    finish(true);
    expect(await off).toMatchObject({ status: "cancelled", state: { lastRequest: null, configured: false } });
  });

  it("does nothing when the caller is no longer allowed", async () => {
    const f = fixture();
    await f.configure();
    expect((await f.rgb.apply("off", () => false)).status).toBe("cancelled");
    expect(f.load).not.toHaveBeenCalled();
  });

  it("is unavailable away from Windows", async () => {
    const mac = fixture("darwin");
    expect((await mac.rgb.choose("off", "off")).status).toBe("unsupported");
    expect((await mac.rgb.apply("off")).status).toBe("unsupported");
    expect(mac.list).not.toHaveBeenCalled();
  });

  it("saves the picked names and restores only well-formed version 2 setups", async () => {
    const save = vi.fn<(selection: unknown) => Promise<void>>(async () => undefined);
    const names = ["off", "warm orange"];
    const first = createOpenRgbControl({ platform: "win32", list: async () => names, load: async () => true, store: { load: async () => null, save } });
    await first.choose("off", "off");
    await first.choose("restore", "warm orange");
    expect(save).toHaveBeenLastCalledWith({ off: "off", restore: "warm orange" });

    const second = createOpenRgbControl({ platform: "win32", list: async () => names, load: async () => true,
      store: { load: async () => ({ version: 2, off: "off", restore: "warm orange" }), save } });
    await second.restoreSaved();
    expect(second.get()).toMatchObject({ configured: true, selected: { off: "off", restore: "warm orange" } });

    for (const saved of [{ version: 1, off: "C:\\a.orp", restore: "C:\\b.orp" }, { version: 2, off: "same", restore: "same" }, { version: 2, off: "x\u0000" }]) {
      const old = createOpenRgbControl({ platform: "win32", list: async () => names, load: async () => true, store: { load: async () => saved, save } });
      await old.restoreSaved();
      expect(old.get().configured).toBe(false);
    }
  });
});
