import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PC_PRESENCE_PATH, PRESENCE_LEASE_MS } from "@vmc/shared";
import { createPcPresenceReceiver } from "./pcPresenceReceiver";

const servers = vi.hoisted(() => [] as Server[]);
vi.mock("node:http", async (importOriginal) => {
  const http = await importOriginal<typeof import("node:http")>();
  return { ...http, createServer: ((...args: Parameters<typeof http.createServer>) => {
    const server = http.createServer(...args);
    servers.push(server);
    return server;
  }) as typeof http.createServer };
});

const KEY = "ab".repeat(32);
const OTHER_KEY = "ac".repeat(32);

const receivers: ReturnType<typeof createPcPresenceReceiver>[] = [];

afterEach(async () => {
  await Promise.all(receivers.splice(0).map((receiver) => receiver.close()));
});

async function fixture() {
  let wall = 1_000_000;
  let mono = 50;
  const receiver = createPcPresenceReceiver(KEY, { wall: () => wall, monotonic: () => mono });
  receivers.push(receiver);
  const port = await receiver.start(0);
  const url = `http://127.0.0.1:${port}${PC_PRESENCE_PATH}`;
  const request = async (body: unknown, options: { token?: string; path?: string; type?: string } = {}) => {
    const response = await fetch(url + (options.path ?? ""), {
      method: "POST",
      headers: {
        "Content-Type": options.type ?? "application/json",
        Authorization: `Bearer ${options.token ?? KEY}`,
      },
      body: JSON.stringify(body),
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
    return response.status;
  };
  return {
    ...receiver, request, url,
    report: async (state: string) => request({ state, observedAtMs: wall }),
    advance: (ms: number) => { wall += ms; mono += ms; },
    advanceMono: (ms: number) => { mono += ms; },
    timestamp: () => wall,
  };
}

describe("phone presence reports over the loopback HTTP entry point", () => {
  it("accepts one fresh report for a short, non-renewable-by-replay lease", async () => {
    const f = await fixture();
    expect(f.read()).toBe("unknown");
    expect(await f.report("home")).toBe(204);
    expect(f.read()).toBe("home");
    expect(await f.report("home")).toBe(400);
    f.advanceMono(PRESENCE_LEASE_MS);
    expect(f.read()).toBe("unknown");
  });

  it("rejects wrong credentials, private fields, stale observations and the wrong endpoint", async () => {
    const f = await fixture();
    const observation = { state: "away", observedAtMs: f.timestamp() };
    expect(await f.request(observation, { token: OTHER_KEY })).toBe(401);
    expect(await f.request(observation, { type: "text/plain" })).toBe(415);
    expect(await f.request(observation, { path: "?unexpected" })).toBe(404);
    expect(await f.request({ ...observation, extra: "private" })).toBe(400);
    expect(await f.request({ state: "x".repeat(130) })).toBe(413);
    expect(await f.request({ ...observation, observedAtMs: f.timestamp() + 6_000 })).toBe(400);
    expect(f.read()).toBe("unknown");
    f.advance(76_000);
    expect(await f.request(observation)).toBe(400);
    expect(await f.report("away")).toBe(204);
    expect(f.read()).toBe("away");
  });

  it("forgets prior evidence on suspend and requires a new report after resume", async () => {
    const f = await fixture();
    const observation = { state: "away", observedAtMs: f.timestamp() };
    expect(await f.request(observation)).toBe(204);
    f.advance(5_000);
    f.reset(true);
    expect(f.read()).toBe("unknown");
    expect(await f.report("home")).toBe(503);
    f.advance(5_000);
    f.reset(false);
    expect(await f.request(observation)).toBe(400);
    expect(await f.report("home")).toBe(204);
    f.advance(1_000);
    expect(await f.report("unknown")).toBe(204);
    expect(f.read()).toBe("unknown");
  });

  it("separates waiting, uncertainty and expiry without retaining a location state", async () => {
    const f = await fixture();
    expect(f.readStatus()).toEqual({ signal: "waiting", presence: "unknown" });
    expect(await f.report("away")).toBe(204);
    expect(f.readStatus()).toEqual({ signal: "fresh", presence: "away" });
    f.advance(1_000);
    expect(await f.report("unknown")).toBe(204);
    expect(f.readStatus()).toEqual({ signal: "reported-unknown", presence: "unknown" });
    f.advanceMono(PRESENCE_LEASE_MS);
    expect(f.readStatus()).toEqual({ signal: "stale", presence: "unknown" });
    expect(f.readStatus()).toEqual({ signal: "stale", presence: "unknown" });
    f.reset(true);
    expect(f.readStatus()).toEqual({ signal: "paused", presence: "unknown" });
    f.reset(false);
    expect(f.readStatus()).toEqual({ signal: "waiting", presence: "unknown" });
  });

  it("keeps accepting reports after a transient error on the listening server", async () => {
    const f = await fixture();
    expect(await f.report("home")).toBe(204);
    servers.at(-1)!.emit("error", Object.assign(new Error("accept failed"), { code: "EMFILE" }));
    expect(f.readStatus()).toEqual({ signal: "waiting", presence: "unknown" });
    f.advance(1_000);
    expect(await f.report("away")).toBe(204);
    expect(f.readStatus()).toEqual({ signal: "fresh", presence: "away" });
  });

  it("bounces fast repeated reports without revealing the last state", async () => {
    const f = await fixture();
    expect(await f.report("home")).toBe(204);
    f.advance(1);
    expect(await f.report("away")).toBe(429);
    expect(f.read()).toBe("home");
    expect((await fetch(f.url)).status).toBe(404);
  });
});
