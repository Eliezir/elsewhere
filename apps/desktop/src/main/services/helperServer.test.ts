import { afterEach, expect, it, vi } from "vitest";
import { checkHelper, helperLink, parseHelperLink, wakeWithHelper } from "@vmc/shared/helper";
import { parsePairLink } from "@vmc/shared/phone";
import { createHelperServer } from "./helperServer";

const config = { token: "a".repeat(43), mac: "aa:bb:cc:dd:ee:ff", name: "Studio PC" };
const running: ReturnType<typeof createHelperServer>[] = [];
afterEach(() => { for (const server of running.splice(0)) server.stop(); vi.useRealTimers(); });

function make(over: Partial<Parameters<typeof createHelperServer>[0]> = {}) {
  const deps = { address: vi.fn(async (): Promise<string | null> => "127.0.0.1"), has: vi.fn(() => true), wake: vi.fn(async () => {}) };
  const server = createHelperServer({ ...deps, ...over }, 0);
  running.push(server);
  const pair = (token = config.token) => ({ host: "127.0.0.1", port: server.status().port, token });
  return { deps, server, pair };
}

it("wakes only the PC chosen on it, and only for someone with the code", async () => {
  const { deps, server, pair } = make();
  await server.start(config);
  await expect(checkHelper(pair())).resolves.toBe("Studio PC");
  expect(deps.wake).not.toHaveBeenCalled();
  await wakeWithHelper(pair());
  expect(deps.wake).toHaveBeenCalledExactlyOnceWith(config.mac);
  await expect(wakeWithHelper(pair("b".repeat(43)))).rejects.toThrow("new code");
  const { port } = pair();
  const plain = await fetch(`http://127.0.0.1:${port}/v1/wake`, { method: "POST" });
  expect(plain.status).toBe(401);
  // Neither the address nor anything else in a request can name another PC.
  const other = await fetch(`http://127.0.0.1:${port}/v1/wake?mac=00:00:00:00:00:01`, { method: "POST", headers: { authorization: `Bearer ${config.token}` } });
  expect(other.status).toBe(404);
  expect(deps.wake).toHaveBeenCalledOnce();
});

it("shuts out earlier codes after a new one, and everyone once it's off", async () => {
  const { server, pair } = make();
  await server.start(config);
  await server.start({ ...config, token: "c".repeat(43) });
  await expect(checkHelper(pair())).rejects.toThrow("new code");
  await expect(checkHelper(pair("c".repeat(43)))).resolves.toBe("Studio PC");
  const old = pair("c".repeat(43));
  server.stop();
  expect(server.status()).toMatchObject({ on: false, address: null });
  await expect(checkHelper(old)).rejects.toThrow("isn't answering");
});

it("says when the packet couldn't go out, here and to whoever asked", async () => {
  const wake = vi.fn(async () => { throw new Error("No network."); });
  const { server, pair } = make({ wake });
  await server.start(config);
  await expect(wakeWithHelper(pair())).rejects.toThrow("couldn't send");
  expect(server.status().problem).toBe("No network.");
  wake.mockResolvedValue(undefined as never);
  await server.tryOnce();
  expect(server.status().problem).toBeNull();
});

it("waits for Tailscale, and follows it to another address", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const { deps, server, pair } = make();
  deps.address.mockResolvedValue(null);
  await server.start(config);
  expect(server.status()).toMatchObject({ on: true, address: null, problem: expect.stringContaining("Tailscale") });
  // Sending works without Tailscale, but nobody can reach the helper yet.
  await server.tryOnce();
  expect(server.status().problem).toContain("Tailscale");
  deps.address.mockResolvedValue("127.0.0.1");
  await vi.advanceTimersByTimeAsync(30_000);
  await server.sync();
  await expect(checkHelper(pair())).resolves.toBe("Studio PC");
  const calls = deps.address.mock.calls.length;
  await server.sync();
  expect(deps.address).toHaveBeenCalledTimes(calls);
  deps.has.mockReturnValue(false);
  await server.sync();
  expect(deps.address).toHaveBeenCalledTimes(calls + 1);
  await expect(checkHelper(pair())).resolves.toBe("Studio PC");
});

it("doesn't start after it was turned off while Tailscale was still answering", async () => {
  let answer: (host: string) => void = () => {};
  const { server } = make({ address: () => new Promise((resolve) => { answer = resolve; }) });
  const starting = server.start(config);
  server.stop();
  answer("127.0.0.1");
  await starting;
  expect(server.status()).toMatchObject({ on: false, address: null });
});

it("has links of its own, for Tailscale addresses only", () => {
  const helper = { host: "100.64.0.7", port: 47617, token: config.token };
  expect(parseHelperLink(helperLink(helper))).toEqual(helper);
  expect(parsePairLink(helperLink(helper))).toBeNull();
  expect(parseHelperLink(helperLink(helper).replace("helper?", "pair?"))).toBeNull();
  expect(parseHelperLink(helperLink({ ...helper, host: "203.0.113.5" }))).toBeNull();
});
