import { describe, it, expect, vi } from "vitest";
import { createLocalAppCache } from "./localAppCache";

function fixture(platform = "win32") {
  const samples = vi.fn<() => Promise<number>>().mockResolvedValue(4096);
  const purge = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const confirm = vi.fn<(_: number) => Promise<boolean>>().mockResolvedValue(true);
  const authorized = vi.fn<() => boolean>().mockReturnValue(true);
  const adapter = vi.fn(() => ({ getCacheSize: samples, clearCache: purge }));
  return { controller: createLocalAppCache(platform, adapter), adapter, samples, purge, confirm, authorized };
}

describe("local Elsewhere HTTP cache cleanup", () => {
  it("only inspects by default and never clears with an untrusted caller", async () => {
    const f = fixture();
    expect(await f.controller.inspect()).toEqual({ status: "ready", bytes: 4096 });
    f.authorized.mockReturnValue(false);
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "unsupported" });
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.purge).not.toHaveBeenCalled();
  });

  it("clears only following native confirmation, returning remeasured cache bytes", async () => {
    const f = fixture();
    f.samples.mockResolvedValueOnce(4096).mockResolvedValueOnce(2048).mockResolvedValueOnce(128);
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "cleared", beforeBytes: 2048, remainingBytes: 128 });
    expect(f.confirm).toHaveBeenCalledExactlyOnceWith(4096);
    expect(f.purge).toHaveBeenCalledOnce();
    expect(f.confirm.mock.invocationCallOrder[0]).toBeLessThan(f.purge.mock.invocationCallOrder[0]!);
  });

  it("does not act after cancellation, a closed or replaced window, unavailable or empty cache", async () => {
    const f = fixture();
    f.confirm.mockResolvedValueOnce(false).mockImplementationOnce(async () => {
      f.authorized.mockReturnValue(false);
      return true;
    });
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "cancelled" });
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "cancelled" });
    f.authorized.mockReturnValue(true);
    f.samples.mockResolvedValueOnce(0).mockResolvedValueOnce(-1);
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "empty" });
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "unavailable" });
    expect(f.purge).not.toHaveBeenCalled();
  });

  it("rejects overlapping attempts and accurately discloses an unverified result", async () => {
    const f = fixture();
    let entered!: () => void;
    let release!: (value: boolean) => void;
    const prompting = new Promise<void>((resolve) => { entered = resolve; });
    f.confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => { release = resolve; entered(); }));
    const current = f.controller.clear(f.confirm, f.authorized);
    await prompting;
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "busy" });
    f.purge.mockRejectedValueOnce(new Error("native cache error"));
    release(true);
    expect(await current).toEqual({ status: "unverified" });
    expect(f.purge).toHaveBeenCalledOnce();

    f.samples.mockResolvedValueOnce(1024).mockResolvedValueOnce(1024).mockRejectedValueOnce(new Error("stats unavailable"));
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "cleared-unmeasured" });
  });

  it("does not reach an adapter on macOS or Linux", async () => {
    const f = fixture("darwin");
    expect(await f.controller.inspect()).toEqual({ status: "unsupported" });
    expect(await f.controller.clear(f.confirm, f.authorized)).toEqual({ status: "unsupported" });
    expect(f.adapter).not.toHaveBeenCalled();
  });
});
