import { createServer } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PC_PRESENCE_PATH } from "@vmc/shared";
import { createPcPresenceService } from "./pcPresence";

const services: ReturnType<typeof createPcPresenceService>[] = [];

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.stop()));
});

function fixture(platform = "win32", port = 0) {
  let now = 1_000_000;
  const startService = () => {
    const service = createPcPresenceService(platform, port, { wall: () => now, monotonic: () => now });
    services.push(service);
    return service;
  };
  return { startService, advance: (ms: number) => { now += ms; }, timestamp: () => now };
}

describe("Windows Home / Away service", () => {
  it("is off by default and chooses an advisory policy only from valid manual selections", () => {
    const f = fixture();
    const service = f.startService();
    expect(service.status()).toMatchObject({ phoneStatus: "disabled", presence: "unknown", suggestedIdleMinutes: null });
    expect(service.setManual("oops")).toMatchObject({ presence: "unknown", source: "none" });
    expect(service.setManual("home")).toMatchObject({ presence: "home", source: "manual", suggestedIdleMinutes: 30 });
    expect(service.setManual("away")).toMatchObject({ presence: "away", source: "manual", suggestedIdleMinutes: 10 });
    f.advance(4 * 60 * 60_000);
    expect(service.status()).toMatchObject({ presence: "unknown", source: "none", suggestedIdleMinutes: null });
    service.setManual("away");
    service.reset(true);
    expect(service.status()).toMatchObject({ presence: "unknown", source: "none" });
  });

  it("keeps keys out of status and rotates after disable and restart", async () => {
    const f = fixture();
    const service = f.startService();
    const copy = vi.fn<(key: string) => void>();
    expect(service.copyPairingKey(copy)).toBe(false);
    expect(await service.enable()).toMatchObject({ phoneStatus: "enabled", presence: "unknown", source: "none" });
    expect(service.copyPairingKey(copy)).toBe(true);
    const firstKey = copy.mock.calls[0]![0];
    expect(firstKey).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(service.status())).not.toContain(firstKey);
    expect(await service.disable()).toMatchObject({ phoneStatus: "disabled" });
    expect(service.copyPairingKey(copy)).toBe(false);
    expect(await service.enable()).toMatchObject({ phoneStatus: "enabled" });
    expect(service.copyPairingKey(copy)).toBe(true);
    const secondKey = copy.mock.calls[1]![0];
    expect(secondKey).not.toBe(firstKey);
    service.setManual("home");
    await service.stop();
    const rebooted = f.startService();
    expect(rebooted.status()).toMatchObject({ phoneStatus: "disabled", presence: "unknown" });
    expect(rebooted.copyPairingKey(copy)).toBe(false);
    await rebooted.enable();
    expect(rebooted.copyPairingKey(copy)).toBe(true);
    expect(copy.mock.calls[2]![0]).not.toBe(secondKey);
  });

  it("invalidates a pending copy approval when a key is revoked or the PC sleeps", async () => {
    const service = fixture().startService();
    const copy = vi.fn<(key: string) => void>();
    await service.enable();
    const preparedBeforeRevoke = service.preparePairingKeyCopy();
    expect(preparedBeforeRevoke).not.toBeNull();
    await service.disable();
    await service.enable();
    expect(preparedBeforeRevoke?.(copy)).toBe(false);
    expect(copy).not.toHaveBeenCalled();

    const preparedBeforeSleep = service.preparePairingKeyCopy();
    service.reset(true);
    expect(service.status()).toMatchObject({ phoneSignal: "paused", presence: "unknown", suggestedIdleMinutes: null });
    expect(service.preparePairingKeyCopy()).toBeNull();
    service.reset(false);
    expect(preparedBeforeSleep?.(copy)).toBe(false);
    expect(copy).not.toHaveBeenCalled();

    const current = service.preparePairingKeyCopy();
    expect(current?.(copy)).toBe(true);
    expect(current?.(copy)).toBe(false);
    expect(copy).toHaveBeenCalledTimes(1);
  });

  it("cancels an in-flight enable and never exposes an old key", async () => {
    const service = fixture().startService();
    const enabling = service.enable();
    const disabling = service.disable();
    await Promise.all([enabling, disabling]);
    expect(service.status()).toMatchObject({ phoneStatus: "disabled" });
    expect(service.copyPairingKey(vi.fn())).toBe(false);
  });

  it("fails closed if the port is occupied, but manual preview still works", async () => {
    const portOwner = createServer();
    try {
      const port = await new Promise<number>((resolve) => portOwner.listen(0, "127.0.0.1", () => {
        const address = portOwner.address();
        if (address !== null && typeof address !== "string") resolve(address.port);
      }));
      const service = fixture("win32", port).startService();
      expect(await service.enable()).toMatchObject({ phoneStatus: "unavailable", presence: "unknown" });
      expect(service.setManual("home")).toMatchObject({ phoneStatus: "unavailable", presence: "home", source: "manual" });
      expect(service.copyPairingKey(vi.fn())).toBe(false);
    } finally {
      await new Promise<void>((resolve) => portOwner.close(() => resolve()));
    }
  });

  it("rejects an old key over HTTP after disable and re-enable", async () => {
    const portOwner = createServer();
    const port = await new Promise<number>((resolve) => portOwner.listen(0, "127.0.0.1", () => {
      const address = portOwner.address();
      if (address !== null && typeof address !== "string") resolve(address.port);
    }));
    await new Promise<void>((resolve) => portOwner.close(() => resolve()));
    const f = fixture("win32", port);
    const service = f.startService();
    const copy = vi.fn<(key: string) => void>();
    await service.enable();
    expect(service.copyPairingKey(copy)).toBe(true);
    await service.disable();
    await service.enable();
    expect(service.copyPairingKey(copy)).toBe(true);
    const send = (key: string) => fetch(`http://127.0.0.1:${port}${PC_PRESENCE_PATH}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ state: "home", observedAtMs: f.timestamp() }),
    });
    expect((await send(copy.mock.calls[0]![0])).status).toBe(401);
    expect(service.status()).toMatchObject({ presence: "unknown" });
    expect((await send(copy.mock.calls[1]![0])).status).toBe(204);
    expect(service.status()).toMatchObject({ presence: "home", source: "phone" });
  });

  it("never activates on other platforms", async () => {
    const service = fixture("darwin").startService();
    expect(await service.enable()).toEqual({ status: "unsupported" });
    expect(service.setManual("away")).toEqual({ status: "unsupported" });
  });
});
