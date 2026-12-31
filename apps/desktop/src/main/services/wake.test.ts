import { describe, expect, it, vi } from "vitest";
import { broadcastAddresses, macBytes, magicPacket, ownsMac, wakeHost } from "./wake";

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

describe("ownsMac", () => {
  it("knows this computer's own cards, however the address is written", () => {
    const interfaces = { en0: [{ address: "192.168.1.42", mac: "aa:bb:cc:dd:ee:ff" }] } as unknown as Parameters<typeof ownsMac>[1];
    expect(ownsMac("AA-BB-CC-DD-EE-FF", interfaces)).toBe(true);
    expect(ownsMac("aa:bb:cc:dd:ee:00", interfaces)).toBe(false);
  });
});

describe("wakeHost", () => {
  const all = { mac: "aa:bb:cc:dd:ee:ff", key: { device: "wake-pc", token: "fixture" }, helper: { host: "100.64.0.7", port: 47617, token: "a".repeat(43) } };
  const none = { mac: null, key: null, helper: null };
  const ways = (packet: string | null, alexa: string | null = null, helper: string | null = null) => {
    const way = (problem: string | null) => vi.fn(async () => { if (problem) throw new Error(problem); });
    return { packet: way(packet), alexa: way(alexa), helper: way(helper) };
  };

  it("asks every way in one press, since this computer can't tell which network the PC is on", async () => {
    const send = ways(null);
    await expect(wakeHost(all, send)).resolves.toEqual({ ok: true, alexa: true, helper: true, error: null });
    expect(send.packet).toHaveBeenCalledExactlyOnceWith(all.mac);
    expect(send.alexa).toHaveBeenCalledExactlyOnceWith(all.key);
    expect(send.helper).toHaveBeenCalledExactlyOnceWith(all.helper);
  });

  it("uses only what is set up", async () => {
    const send = ways(null);
    await expect(wakeHost({ ...none, mac: all.mac }, send)).resolves.toEqual({ ok: true, alexa: false, helper: false, error: null });
    await expect(wakeHost({ ...none, helper: all.helper }, send)).resolves.toEqual({ ok: true, alexa: false, helper: true, error: null });
    expect(send.alexa).not.toHaveBeenCalled();
    expect(send.packet).toHaveBeenCalledOnce();
    await expect(wakeHost(none, send)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("Set up") });
  });

  it("is fine when either far way worked, and otherwise says what went wrong even if the packet went out", async () => {
    await expect(wakeHost(all, ways("no network", "limit", null))).resolves.toEqual({ ok: true, alexa: false, helper: true, error: null });
    await expect(wakeHost(all, ways("no network", null, "gone"))).resolves.toEqual({ ok: true, alexa: true, helper: false, error: null });
    await expect(wakeHost(all, ways(null, "limit", "No helper."))).resolves.toEqual({ ok: true, alexa: false, helper: false, error: "No helper. Alexa: limit" });
    await expect(wakeHost({ ...none, mac: all.mac }, ways("no network"))).resolves.toEqual({ ok: false, alexa: false, helper: false, error: "no network" });
  });
});
