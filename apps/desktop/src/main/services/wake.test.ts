import { describe, expect, it, vi } from "vitest";
import { broadcastAddresses, macBytes, magicPacket, wakeHost } from "./wake";

describe("magicPacket", () => {
  it("is six 0xff bytes followed by the MAC repeated sixteen times", () => {
    const packet = magicPacket("aa:bb:cc:dd:ee:ff");
    expect(packet?.length).toBe(102);
    expect(packet?.subarray(0, 6).every((byte) => byte === 0xff)).toBe(true);
    expect(packet?.subarray(6, 12).toString("hex")).toBe("aabbccddeeff");
    expect(packet?.subarray(96, 102).toString("hex")).toBe("aabbccddeeff");
  });

  it("accepts dashes and rejects malformed addresses", () => {
    expect(macBytes("AA-BB-CC-DD-EE-FF")?.toString("hex")).toBe("aabbccddeeff");
    expect(magicPacket("aa:bb:cc")).toBeNull();
    expect(magicPacket("zz:bb:cc:dd:ee:ff")).toBeNull();
  });
});

describe("broadcastAddresses", () => {
  it("derives each interface's directed broadcast and skips loopback and IPv6", () => {
    const interfaces = {
      lo0: [{ address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", internal: true }],
      en0: [
        { address: "192.168.1.42", netmask: "255.255.255.0", family: "IPv4", internal: false },
        { address: "fe80::1", netmask: "ffff:ffff:ffff:ffff::", family: "IPv6", internal: false },
      ],
    } as unknown as Parameters<typeof broadcastAddresses>[0];
    expect(broadcastAddresses(interfaces)).toEqual(["255.255.255.255", "192.168.1.255"]);
  });
});

describe("wakeHost", () => {
  const mac = "aa:bb:cc:dd:ee:ff";
  const key = { device: "wake-pc", token: "fixture" };
  const ways = (packet: Error | null, alexa: Error | null) => ({
    packet: vi.fn(async () => { if (packet) throw packet; }),
    alexa: vi.fn(async () => { if (alexa) throw alexa; }),
  });

  it("asks both ways in one press, since the Mac can't tell which network the PC is on", async () => {
    const send = ways(null, null);
    await expect(wakeHost({ mac, key }, send)).resolves.toEqual({ ok: true, alexa: true, error: null });
    expect(send.packet).toHaveBeenCalledExactlyOnceWith(mac);
    expect(send.alexa).toHaveBeenCalledExactlyOnceWith(key);
  });

  it("uses only what is set up", async () => {
    const send = ways(null, null);
    await expect(wakeHost({ mac, key: null }, send)).resolves.toEqual({ ok: true, alexa: false, error: null });
    expect(send.alexa).not.toHaveBeenCalled();
    await expect(wakeHost({ mac: null, key }, send)).resolves.toEqual({ ok: true, alexa: true, error: null });
    expect(send.packet).toHaveBeenCalledOnce();
    await expect(wakeHost({ mac: null, key: null }, send)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("Set up") });
  });

  it("reports Alexa's problem even when the packet went out, and hides the packet's when Alexa took it", async () => {
    await expect(wakeHost({ mac, key }, ways(null, new Error("limit")))).resolves.toEqual({ ok: true, alexa: false, error: "limit" });
    await expect(wakeHost({ mac, key }, ways(new Error("no network"), null))).resolves.toEqual({ ok: true, alexa: true, error: null });
    await expect(wakeHost({ mac, key: null }, ways(new Error("no network"), null))).resolves.toEqual({ ok: false, alexa: false, error: "no network" });
  });
});
