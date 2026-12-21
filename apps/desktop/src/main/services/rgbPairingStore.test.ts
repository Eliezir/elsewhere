import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRgbPairStore, createRgbRelayStore } from "./rgbPairingStore";
import { createRgbRelay, type requestRgb } from "./rgbRelay";
import { createRgbRemoteClient, scopeRgbRemoteClient } from "./rgbRemoteClient";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "rgb-pair-")); });
afterEach(() => { vi.useRealTimers(); rmSync(dir, { recursive: true, force: true }); });

const code = "x".repeat(43);
const pair = { origin: new URL("ssh://me@pc.home/"), code };
const session = { code: 200 as const, session: "s".repeat(43) };
const ok = { code: 200 as const };
const encryption = {
  isEncryptionAvailable: () => true,
  encryptString: (text: string) => Buffer.from([...text].reverse().join("") + "!"),
  decryptString: (data: Buffer) => [...data.toString().slice(0, -1)].reverse().join(""),
};

it("keeps one Mac pairing per PC across restarts, readable only by the user", () => {
  const file = join(dir, "pairing.json");
  createRgbPairStore(file).set("pc-a", pair);
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  const reopened = createRgbPairStore(file);
  expect(reopened.get("pc-a")).toEqual(pair);
  expect(reopened.get("pc-b")).toBeNull();
  reopened.set("pc-a", null);
  expect(createRgbPairStore(file).get("pc-a")).toBeNull();
});

it("drops malformed or unsafe saved pairings", () => {
  const file = join(dir, "pairing.json");
  writeFileSync(file, JSON.stringify({ version: 1, pairs: {
    a: { origin: "http://127.0.0.1", code }, b: { origin: "https://evil.example", code }, c: { origin: "ssh://me@pc/", code: "short" }, d: null,
  } }));
  const store = createRgbPairStore(file);
  for (const key of ["a", "b", "c", "d"]) expect(store.get(key)).toBeNull();
  writeFileSync(file, "{");
  expect(createRgbPairStore(file).get("a")).toBeNull();
});

it("saves the Windows code encrypted only, and revoking removes it", () => {
  const file = join(dir, "relay.json");
  const store = createRgbRelayStore(file, encryption);
  const secret = "abc".padEnd(43, "Z");
  expect(store.save(secret)).toBe(true);
  expect(readFileSync(file, "utf8")).not.toContain(secret);
  expect(store.load()).toBe(secret);
  store.clear();
  expect(store.load()).toBeNull();
  expect(createRgbRelayStore(file, { ...encryption, isEncryptionAvailable: () => false }).save(secret)).toBe(false);
  expect(store.load()).toBeNull();
});

it("the relay listens again with the saved code", async () => {
  const relay = createRgbRelay(vi.fn(), 0);
  try {
    expect(await relay.start(code)).toBe(true);
    expect(relay.getCode()).toBe(code);
    // A saved pairing is not a Mac using the lights.
    expect(relay.session.presence()).toBe("unknown");
  } finally {
    relay.stop();
  }
});

it("a saved pairing sends nothing until a light request, which connects first", async () => {
  vi.useFakeTimers();
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce(session).mockResolvedValue(ok);
  const client = createRgbRemoteClient(post);
  const scoped = scopeRgbRemoteClient(client, () => "pc-a", () => client.resume(pair));
  expect(scoped.status("pc-a")).toMatchObject({ connection: "disconnected", canReconnect: true });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(post).not.toHaveBeenCalled();
  expect(await scoped.run("pc-a", () => client.request("off"))).toMatchObject({ connection: "connected" });
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "off"]);
  await client.disconnect({ keepPairing: true });
  expect(client.status()).toMatchObject({ connection: "disconnected", canReconnect: true });
  await client.disconnect();
  expect(client.pairing()).toBeNull();
});

it("keeps the pairing when the PC is unreachable and drops it once Windows refuses the code", async () => {
  const post = vi.fn<typeof requestRgb>().mockResolvedValueOnce({ code: 409 }).mockResolvedValueOnce({ code: 403 });
  const client = createRgbRemoteClient(post);
  client.resume(pair);
  expect(await client.request("off")).toMatchObject({ connection: "unverified", canReconnect: true });
  expect(await client.request("off")).toMatchObject({ connection: "disconnected", canReconnect: false });
  await client.request("off");
  expect(post.mock.calls.map((call) => call[2])).toEqual(["connect", "connect"]);
});

it("loads the pairing of the PC being selected, never the previous one", () => {
  const other = { origin: new URL("ssh://me@other/"), code: "y".repeat(43) };
  const client = createRgbRemoteClient(vi.fn<typeof requestRgb>());
  let selected = "pc-a";
  const scoped = scopeRgbRemoteClient(client, () => selected, (profile) => {
    if (profile === "pc-a") client.resume(pair);
    if (profile === "pc-b") client.resume(other);
  });
  expect(client.pairing()).toBe(pair);
  selected = "pc-b"; scoped.syncSelection();
  expect(client.pairing()).toBe(other);
  selected = "pc-c"; scoped.syncSelection();
  expect(client.pairing()).toBeNull();
});
