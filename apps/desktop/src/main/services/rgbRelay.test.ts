import { request } from "node:http";
import { describe, expect, it, vi } from "vitest";
import type { RgbAction, RgbResult } from "@vmc/shared/rgb";
import { createRgbRelay, createRgbSession, rgbOrigin } from "./rgbRelay";
import { createRgbRemoteClient, finishRgbBeforeQuit } from "./rgbRemoteClient";

const state = { supported: true, server: "ready" as const, profiles: ["off", "on"], selected: { off: "off", restore: "on" }, configured: true, lastRequest: null };
const makeApply = () => vi.fn<(action: RgbAction, allow: () => boolean) => Promise<RgbResult>>(async (...[, allow]) => ({ status: allow() ? "requested" : "cancelled", state }));

function post(port: number, action: string, code: string, session = "", origin?: string) {
  return new Promise<{ code: number; session?: string; last?: RgbAction | null }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/elsewhere-rgb/v1/" + action, method: "POST",
      headers: { authorization: "Bearer " + code, "x-elsewhere-rgb-session": session, "content-length": "0", ...(origin ? { origin } : {}) },
    }, (res) => {
      let text = "";
      res.on("data", (chunk) => { text += String(chunk); });
      res.on("end", () => resolve({ code: res.statusCode ?? 0, ...JSON.parse(text) }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("paired RGB over the loopback listener", () => {
  it("requires pairing and an active session, only accepts fixed actions, and revokes the key on stop", async () => {
    const apply = makeApply();
    const relay = createRgbRelay(apply, 0);
    try {
      expect(await relay.start()).toBe(true);
      const address = relay.address();
      if (!address || typeof address === "string") throw new Error("No loopback address");
      expect(address.address).toEqual("127.0.0.1");
      const code = relay.getCode()!;
      const { port } = address;
      expect((await post(port, "connect", "bogus")).code).toBe(403);
      expect((await post(port, "off", code)).code).toBe(409);
      const pairing = await post(port, "connect", code);
      expect(pairing.session).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect((await post(port, "off", code, pairing.session, "https://other.example")).code).toBe(403);
      expect((await post(port, "shell", code, pairing.session)).code).toBe(403);
      expect((await post(port, "off", code, pairing.session)).code).toBe(200);
      expect(apply).toHaveBeenCalledOnce();
      expect(relay.session.presence()).toBe("connected");
      expect((await post(port, "disconnect", code, pairing.session)).code).toBe(200);
      expect(relay.session.presence()).toBe("disconnected");
      expect((await post(port, "restore", code, pairing.session)).code).toBe(409);
      relay.stop();
      expect(relay.getCode()).toBeNull();
      expect(relay.session.presence()).toBe("unknown");
      expect(await relay.start()).toBe(true);
      expect(relay.getCode()).not.toBe(code);
    } finally {
      relay.stop();
    }
  });

  it("lets the phone switch the lights with its own key, apart from the Mac's pairing", async () => {
    const apply = makeApply();
    const relay = createRgbRelay(apply, 0);
    try {
      let last: RgbAction | null = null;
      apply.mockImplementation(async (action, allowed) => { if (allowed()) last = action; return { status: allowed() ? "requested" : "cancelled", state }; });
      const key = await relay.allowPhone(async () => ({ setUp: true, work: true, last }));
      const address = relay.address();
      if (!key || !address || typeof address === "string") throw new Error("Relay startup failed");
      const { port } = address;
      expect(address.address).toBe("127.0.0.1");
      expect(await post(port, "phone/status", key)).toEqual({ code: 200, setUp: true, work: true, last: null });
      expect(await post(port, "phone/off", key)).toMatchObject({ code: 200, last: "off" });
      // Nobody counts as using the lights from a Mac, and the key opens nothing else.
      expect(relay.session.presence()).toBe("unknown");
      expect(relay.getCode()).toBeNull();
      expect((await post(port, "connect", key)).code).toBe(403);
      expect((await post(port, "phone/shell", key)).code).toBe(403);
      expect((await post(port, "phone/off", "x".repeat(43))).code).toBe(403);
      expect((await post(port, "phone/off", key, "", "https://other.example")).code).toBe(403);
      expect(apply).toHaveBeenCalledOnce();
      // The Mac pairs on the same port. Its code isn't the phone's, and revoking it leaves the phone alone.
      expect(await relay.start()).toBe(true);
      const code = relay.getCode()!;
      expect((await post(port, "phone/status", code)).code).toBe(403);
      expect((await post(port, "connect", code)).code).toBe(200);
      relay.stop();
      expect((await post(port, "connect", code)).code).toBe(403);
      expect((await post(port, "phone/restore", key)).code).toBe(200);
      apply.mockResolvedValueOnce({ status: "server-unavailable", state });
      expect((await post(port, "phone/off", key)).code).toBe(409);
      relay.close();
      expect(relay.address()).toBeNull();
    } finally {
      relay.close();
    }
  });

  it("tells the paired Mac how the lights are with every answer", async () => {
    let last: RgbAction | null = null;
    const relay = createRgbRelay(async (action) => { last = action; return { status: "requested", state }; }, 0, () => last);
    try {
      await relay.start();
      const address = relay.address();
      const code = relay.getCode();
      if (!address || typeof address === "string" || !code) throw new Error("Relay startup failed");
      const { session, ...hello } = await post(address.port, "connect", code);
      expect(hello).toEqual({ code: 200, last: null });
      expect(await post(address.port, "off", code, session)).toEqual({ code: 200, last: "off" });
      last = "restore";
      expect(await post(address.port, "heartbeat", code, session)).toEqual({ code: 200, last: "restore" });
      expect(await post(address.port, "off", code, "x".repeat(43))).toEqual({ code: 409 });
    } finally {
      relay.stop();
    }
  });

  it("a network timeout never becomes disconnected evidence", () => {
    let now = 0;
    const session = createRgbSession(() => now, () => "X".repeat(43));
    const id = session.connect();
    expect(session.presence()).toBe("connected");
    now = 45_001;
    expect(session.presence()).toBe("unknown");
    expect(session.touch(id, true)).toBe(false);
    session.invalidate();
    expect(session.presence()).toBe("unknown");
  });

  it("uses a standard HTTPS Tailscale Serve host only", () => {
    expect(rgbOrigin("pc.example.ts.net")?.origin).toBe("https://pc.example.ts.net");
    expect(rgbOrigin("HTTPS://PC.EXAMPLE.TS.NET/")?.origin).toBe("https://pc.example.ts.net");
    for (const value of ["http://pc.example.ts.net", "pc.example.ts.net.evil.invalid", "https://attacker@pc.example.ts.net",
      "https://pc.example.ts.net/forward", "https://pc.example.ts.net:5555", "127.0.0.1"]) expect(rgbOrigin(value)).toBeNull();
  });
});

it("the normal quitting client waits for an authenticated receipt through the loopback relay", async () => {
  const apply = makeApply();
  const relay = createRgbRelay(apply, 0);
  try {
    expect(await relay.start()).toBe(true);
    const address = relay.address();
    const code = relay.getCode();
    if (!address || typeof address === "string" || code === null) throw new Error("Relay startup failed");
    const mac = createRgbRemoteClient(async (...[, key, operation, session]) => {
      const reply = await post(address.port, operation, key, session);
      return { code: reply.code === 200 || reply.code === 403 ? reply.code : 409, ...(reply.session ? { session: reply.session } : {}) };
    });
    await mac.connect({ origin: new URL("https://pc.example.ts.net"), code });
    expect(mac.status().connection).toBe("connected");
    expect(relay.session.presence()).toBe("connected");
    await mac.action("restore");
    expect(apply).toHaveBeenCalledOnce();
    await finishRgbBeforeQuit(mac);
    expect(mac.status().reason).toBe("Windows confirmed the disconnect.");
    expect(relay.session.presence()).toBe("disconnected");
  } finally {
    relay.stop();
  }
});
