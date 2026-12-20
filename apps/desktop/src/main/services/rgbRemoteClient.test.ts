import { afterEach, expect, it, vi } from "vitest";
import { createRgbRemoteClient, finishRgbBeforeQuit } from "./rgbRemoteClient";
import type { requestRgb } from "./rgbRelay";

const target = { origin: new URL("https://pc.home.ts.net"), code: "x".repeat(43) };
const connected = { code: 200 as const, session: "s".repeat(43) };
const ok = { code: 200 as const };

afterEach(() => { vi.useRealTimers(); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => { resolve = settle; });
  return { promise, resolve };
}

it("renews a pairing without presenting false Mac absence to Windows", async () => {
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(connected)
    .mockResolvedValueOnce({ ...connected, session: "n".repeat(43) })
    .mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  await client.connect(target);
  expect(await client.reconnect()).toMatchObject({ connection: "connected", canReconnect: true });
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "connect"]);
  await client.disconnect();
  expect(post.mock.calls[2]).toEqual([target.origin, target.code, "disconnect", "n".repeat(43)]);
  expect(client.status()).toMatchObject({ connection: "disconnected", canReconnect: false, reason: "Windows confirmed the disconnect." });
});

it("closes an authenticated reply that arrives after suspend/disconnect rather than reviving it", async () => {
  const handshake = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockReturnValueOnce(handshake.promise).mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  const pairing = client.connect(target);
  const closing = client.disconnect();
  expect(client.status()).toMatchObject({ connection: "disconnected", canReconnect: false });
  handshake.resolve(connected);
  await Promise.all([pairing, closing]);
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "disconnect"]);
  expect(client.status()).toMatchObject({ connection: "disconnected", canReconnect: false, reason: "Windows confirmed the disconnect." });
});

it("does not confuse heartbeat loss with a confirmed departure and can manually re-pair", async () => {
  vi.useFakeTimers();
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(connected).mockResolvedValueOnce({ code: 409 })
    .mockResolvedValueOnce(connected).mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  await client.connect(target);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(client.status()).toMatchObject({ connection: "unverified", canReconnect: true });
  expect((await client.action("off")).connection).toBe("unverified");
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "heartbeat"]);
  expect((await client.reconnect()).connection).toBe("connected");
  await client.disconnect();
  expect(vi.getTimerCount()).toBe(0);
});

it("gives disconnect priority over a pending light request and does not assert Windows acknowledgment on failure", async () => {
  const command = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(connected).mockReturnValueOnce(command.promise)
    .mockRejectedValueOnce(new Error("offline"));
  const client = createRgbRemoteClient(post);
  await client.connect(target);
  const request = client.action("restore");
  await client.disconnect();
  command.resolve(ok);
  await request;
  expect(client.status()).toMatchObject({ connection: "disconnected", canReconnect: false, reason: expect.stringContaining("did not confirm") });
});

it("never keeps the Mac app open indefinitely to wait for a disconnect", async () => {
  vi.useFakeTimers();
  const disconnect = vi.fn(() => new Promise<void>(() => undefined));
  expect(finishRgbBeforeQuit({ hasLiveOrPendingSession: () => false, disconnect })).toBeNull();
  let canQuit = false;
  void finishRgbBeforeQuit({ hasLiveOrPendingSession: () => true, disconnect })?.then(() => { canQuit = true; });
  await vi.advanceTimersByTimeAsync(1_999);
  expect(canQuit).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(canQuit).toBe(true);
  expect(disconnect).toHaveBeenCalledOnce();
});
