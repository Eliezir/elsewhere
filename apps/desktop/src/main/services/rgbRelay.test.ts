import { request } from "node:http";
import { describe, expect, it, vi } from "vitest";
import type { RgbAction, RgbResult } from "@vmc/shared/rgb";
import { createRgbRelay, createRgbSession, rgbOrigin } from "./rgbRelay";
import { createRgbRemoteClient, finishRgbBeforeQuit } from "./rgbRemoteClient";

const state = { supported: true, server: "ready" as const, profiles: ["off", "on"], selected: { off: "off", restore: "on" }, configured: true, lastRequest: null };
const makeApply = () => vi.fn<(action: RgbAction, allow: () => boolean) => Promise<RgbResult>>(async (...[, allow]) => ({ status: allow() ? "requested" : "cancelled", state }));

function post(port: number, action: string, code: string, session = "", origin?: string) {
  return new Promise<{ code: number; session?: string }>((resolve, reject) => {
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
