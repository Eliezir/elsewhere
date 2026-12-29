import { afterEach, expect, it, vi } from "vitest";
import { createRgbRemoteClient, finishRgbBeforeQuit, scopeRgbRemoteClient } from "./rgbRemoteClient";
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

it("clears the old profile without an authenticated disconnect or a stale light request", async () => {
  vi.useFakeTimers();
  const post = vi.fn<typeof requestRgb>().mockResolvedValue(connected);
  const client = createRgbRemoteClient(post);
  let profile = "pc-a";
  const routes = scopeRgbRemoteClient(client, () => profile);
  await routes.run("pc-a", () => client.connect(target));
  await routes.run("pc-b", () => client.action("off"));
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect"]);
  profile = "pc-b";
  routes.syncSelection();
  expect(routes.status("pc-a")).toMatchObject({ connection: "unverified", canReconnect: false });
  expect(routes.status("pc-b")).toMatchObject({ connection: "disconnected", canReconnect: false });
  await routes.run("pc-a", () => client.action("off"));
  await routes.run("pc-b", () => client.action("restore"));
  await vi.advanceTimersByTimeAsync(15_000);
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect"]);
  expect(vi.getTimerCount()).toBe(0);
});

it("cannot revive a pairing or send a disconnect when the old handshake arrives after A→B→A", async () => {
  const handshake = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockReturnValueOnce(handshake.promise);
  const client = createRgbRemoteClient(post);
  let profile = "pc-a";
  const routes = scopeRgbRemoteClient(client, () => profile);
  const pairing = routes.run("pc-a", () => client.connect(target));
  profile = "pc-b";
  routes.syncSelection();
  profile = "pc-a";
  routes.syncSelection();
  handshake.resolve(connected);
  expect(await pairing).toMatchObject({ connection: "unverified", canReconnect: false });
  expect(routes.status("pc-a")).toMatchObject({ connection: "disconnected", canReconnect: false });
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect"]);
});

it("does not re-emit an already-sent light request or display its old result on the new PC", async () => {
  const reply = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(connected).mockReturnValueOnce(reply.promise);
  const client = createRgbRemoteClient(post);
  let profile = "pc-a";
  const routes = scopeRgbRemoteClient(client, () => profile);
  await routes.run("pc-a", () => client.connect(target));
  const oldRequest = routes.run("pc-a", () => client.action("off"));
  profile = "pc-b";
  routes.syncSelection();
  reply.resolve(ok);
  expect(await oldRequest).toMatchObject({ connection: "unverified", canReconnect: false });
  expect(routes.status("pc-b")).toMatchObject({ connection: "disconnected", canReconnect: false });
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "off"]);
});

it("changing the relay address is not recorded as Mac absence at the previous endpoint", async () => {
  const post = vi.fn<typeof requestRgb>().mockResolvedValue(connected);
  const client = createRgbRemoteClient(post);
  await client.connect(target);
  await client.connect({ ...target, origin: new URL("https://alternate.home.ts.net") });
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "connect"]);
  await client.disconnect();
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

it("pairs the newly selected PC while the old PC's handshake is still pending", async () => {
  const other = { origin: new URL("https://other.home.ts.net"), code: "y".repeat(43) };
  const stale = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockReturnValueOnce(stale.promise).mockResolvedValue(connected);
  const client = createRgbRemoteClient(post);
  const oldPairing = client.connect(target);
  client.forgetForProfileChange();
  expect(await client.connect(other)).toMatchObject({ connection: "connected", canReconnect: true });
  expect(post.mock.calls.map((call) => [call[0], call[2]])).toEqual([[target.origin, "connect"], [other.origin, "connect"]]);
  stale.resolve(connected);
  await oldPairing;
  expect(client.status()).toMatchObject({ connection: "connected" });
  expect(post).toHaveBeenCalledTimes(2);
});

it("does not report an abandoned old-PC handshake as an unconfirmed disconnect", async () => {
  const stale = deferred<Awaited<ReturnType<typeof requestRgb>>>();
  const post = vi.fn<typeof requestRgb>().mockReturnValueOnce(stale.promise).mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  const oldPairing = client.connect(target);
  client.forgetForProfileChange();
  await client.disconnect();
  expect(client.status().reason).toBe("Disconnected on this Mac.");
  stale.resolve({ code: 409 });
  await oldPairing;
});

it("shows the lights as the PC last reported them, also when the phone switched them", async () => {
  vi.useFakeTimers();
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce({ ...connected, last: "restore" })
    .mockResolvedValueOnce({ code: 200, last: "off" }).mockResolvedValueOnce({ code: 409 }).mockResolvedValue({ code: 200, last: "restore" });
  const client = createRgbRemoteClient(post);
  expect(client.status().last).toBeNull();
  expect((await client.connect(target)).last).toBe("restore");
  await vi.advanceTimersByTimeAsync(15_000);
  expect(client.status().last).toBe("off");
  // Windows refused it, so the lights are still off.
  expect((await client.action("restore")).last).toBe("off");
  expect((await client.action("restore")).last).toBe("restore");
  client.forgetForProfileChange();
  expect(client.status().last).toBeNull();
});

it("trusts its own accepted request when an older PC doesn't report the lights", async () => {
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(connected).mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  expect((await client.connect(target)).last).toBeNull();
  expect((await client.action("off")).last).toBe("off");
  await client.disconnect();
});
