import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ForwardConfig, VmPorts } from "@vmc/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ports: vi.fn(),
  setTarget: vi.fn(),
  reset: vi.fn(),
  notifyLink: vi.fn(),
  notifyPorts: vi.fn(),
}));
vi.mock("electron", () => ({ BrowserWindow: { getAllWindows: () => [] } }));
vi.mock("./forwards", () => ({ setForwardTarget: mocks.setTarget, stopStaleForwards: vi.fn() }));
vi.mock("./vmPorts", () => ({ getVmPorts: mocks.ports }));
vi.mock("./notifications", () => ({ notifier: { resetLink: mocks.reset, handleLink: mocks.notifyLink, handlePorts: mocks.notifyPorts } }));

const A: ForwardConfig = { target: { host: "a", user: "dev" }, profileId: "a", autoForward: true, name: "Host A" };
const B: ForwardConfig = { target: { host: "b", user: "dev" }, profileId: "b", autoForward: true, name: "Host B" };
const READY: VmPorts = { reachable: true, error: null, approvalUrl: null, ports: [] };
const APPROVAL: VmPorts = { reachable: false, error: "approval", approvalUrl: "https://login.tailscale.com/a/example", ports: [] };
const OFFLINE: VmPorts = { reachable: false, error: "offline", approvalUrl: null, ports: [] };

function pending() {
  let resolve!: (result: VmPorts) => void;
  const promise = new Promise<VmPorts>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("VMC_HOME", await mkdtemp(join(tmpdir(), "vmc-forward-config-")));
  vi.stubEnv("VMC_DEBUG_LINK", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("selected host link", () => {
  it.each([READY, APPROVAL, OFFLINE])("ignores a stale result after a host switch: $reachable $error", async (stale) => {
    const { setForwardConfig, refreshLink } = await import("./forwardLoop");
    const { getLinkStatus } = await import("./link");
    await setForwardConfig(A);
    const old = pending();
    mocks.ports.mockReturnValueOnce(old.promise);
    const oldRefresh = refreshLink();
    const guard = mocks.ports.mock.calls[0]?.[2] as () => boolean;
    expect(guard()).toBe(true);
    await setForwardConfig(B);
    expect(guard()).toBe(false);
    expect(getLinkStatus()).toMatchObject({ state: "unknown", target: B.target, profileId: "b", approvalUrl: null });
    expect(mocks.setTarget).toHaveBeenLastCalledWith(B.target);
    mocks.ports.mockResolvedValueOnce(READY);
    expect(await refreshLink()).toMatchObject({ state: "ok", target: B.target, profileId: "b" });
    old.resolve(stale);
    expect(await oldRefresh).toMatchObject({ state: "ok", target: B.target, profileId: "b" });
    expect(mocks.notifyLink).toHaveBeenCalledTimes(1);
    expect(mocks.notifyLink).toHaveBeenCalledWith(expect.objectContaining({ state: "ok" }), "Host B");
    expect(mocks.notifyPorts).toHaveBeenCalledTimes(1);
  });

  it("discards A's first result even when A becomes selected again", async () => {
    const { setForwardConfig, refreshLink, getForwardRevision } = await import("./forwardLoop");
    const { getLinkStatus } = await import("./link");
    await setForwardConfig(A);
    const old = pending();
    mocks.ports.mockReturnValueOnce(old.promise);
    const oldRefresh = refreshLink();
    const firstRevision = getForwardRevision();
    await setForwardConfig(B);
    await setForwardConfig(A);
    expect(getForwardRevision()).toBeGreaterThan(firstRevision);
    old.resolve(APPROVAL);
    await oldRefresh;
    expect(getLinkStatus()).toMatchObject({ state: "unknown", profileId: "a", approvalUrl: null });
    expect(mocks.notifyLink).not.toHaveBeenCalled();
  });

  it("clears approval immediately even when two profiles have the same SSH target", async () => {
    const { setForwardConfig, refreshLink } = await import("./forwardLoop");
    const { getLinkStatus } = await import("./link");
    await setForwardConfig(A);
    mocks.ports.mockResolvedValueOnce(APPROVAL);
    expect(await refreshLink()).toMatchObject({ state: "approval", profileId: "a" });
    await setForwardConfig({ ...A, profileId: "other" });
    expect(getLinkStatus()).toMatchObject({ state: "unknown", profileId: "other", approvalUrl: null });
    expect(mocks.reset).toHaveBeenCalledTimes(2);
  });

  it("doesn't offer Wake while another machine, or one that refuses us, answers at that address", async () => {
    const { setForwardConfig, refreshLink, wakeableHost } = await import("./forwardLoop");
    await setForwardConfig({ ...A, kind: "pc" });
    mocks.ports.mockResolvedValueOnce({ ...OFFLINE, error: "Host key verification failed." }).mockResolvedValueOnce(OFFLINE);
    expect(await refreshLink()).toMatchObject({ state: "offline", canWake: false });
    expect(wakeableHost("a")).toBeNull();
    expect(await refreshLink()).toMatchObject({ state: "offline", canWake: true });
  });

  it("serializes concurrent config saves so the newest configuration wins", async () => {
    const { setForwardConfig, getForwardConfig } = await import("./forwardLoop");
    const writes = [setForwardConfig(A), setForwardConfig(B), setForwardConfig({ ...A, name: "Final" })];
    await Promise.all(writes);
    expect(JSON.parse(await readFile(join(process.env.VMC_HOME!, "forward-config.json"), "utf8"))).toEqual(getForwardConfig());
    expect(getForwardConfig().name).toBe("Final");
  });

  it("offers Wake whenever the selected PC doesn't answer, even right after the app starts", async () => {
    const { setForwardConfig, refreshLink, wakeableHost } = await import("./forwardLoop");
    const config: ForwardConfig = { ...A, kind: "pc", mac: "aa:bb:cc:dd:ee:ff" };
    await setForwardConfig(config);
    mocks.ports.mockResolvedValueOnce(OFFLINE);
    expect(await refreshLink()).toMatchObject({ state: "offline", canWake: true });
    expect(wakeableHost("a")).toEqual({ mac: "aa:bb:cc:dd:ee:ff" });
    expect(wakeableHost("b")).toBeNull();
    for (const answer of [READY, APPROVAL]) {
      mocks.ports.mockResolvedValueOnce(answer);
      expect(await refreshLink()).toMatchObject({ canWake: false });
      expect(wakeableHost("a")).toBeNull();
    }
    await setForwardConfig({ ...config, mac: " " });
    mocks.ports.mockResolvedValueOnce(OFFLINE);
    await refreshLink();
    expect(wakeableHost("a")).toEqual({ mac: null });
    await setForwardConfig({ ...config, kind: "vm" });
    mocks.ports.mockResolvedValueOnce(OFFLINE);
    expect(await refreshLink()).toMatchObject({ state: "offline", canWake: false });
  });
});
