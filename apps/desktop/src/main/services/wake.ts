import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import type { WakeResult } from "@vmc/shared";
import { wakeWithHelper, type HelperPair } from "@vmc/shared/helper";
import { triggerWake, type WakeKey } from "@vmc/shared/voice-monkey";

const PORTS = [9, 7];

export function macBytes(mac: string): Buffer | null {
  const parts = mac.split(/[:-]/);
  if (parts.length !== 6 || !parts.every((part) => /^[0-9a-fA-F]{2}$/.test(part))) return null;
  return Buffer.from(parts.map((part) => Number.parseInt(part, 16)));
}

export function magicPacket(mac: string): Buffer | null {
  const bytes = macBytes(mac);
  if (bytes === null) return null;
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => bytes)]);
}

export function ownsMac(mac: string, interfaces: ReturnType<typeof networkInterfaces>): boolean {
  const own = macBytes(mac);
  return own !== null && Object.values(interfaces).some((entries) => entries?.some((entry) => macBytes(entry.mac)?.equals(own)));
}

export function broadcastAddresses(interfaces: ReturnType<typeof networkInterfaces>): string[] {
  const found = new Set<string>(["255.255.255.255"]);
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      const address = entry.address.split(".").map(Number);
      const mask = entry.netmask.split(".").map(Number);
      found.add(address.map((octet, index) => (octet | (~(mask[index] ?? 0) & 255)) & 255).join("."));
    }
  }
  return [...found];
}

function sendOnce(packet: Buffer, address: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createSocket("udp4");
    const done = (ok: boolean) => {
      socket.close();
      resolve(ok);
    };
    socket.once("error", () => done(false));
    socket.bind(0, () => {
      socket.setBroadcast(true);
      socket.send(packet, port, address, (error) => done(error === null));
    });
  });
}

/** Reaches the PC only on its own network. Throws when nothing could be sent. */
export async function sendPacket(mac: string): Promise<void> {
  const packet = magicPacket(mac);
  if (packet === null) throw new Error("That MAC address isn't valid.");
  const targets = broadcastAddresses(networkInterfaces());
  const results = await Promise.all(targets.flatMap((address) => PORTS.map((port) => sendOnce(packet, address, port))));
  if (!results.some(Boolean)) throw new Error("Couldn't send the wake packet. Is this computer on a network?");
}

interface Ways { mac: string | null; key: WakeKey | null; helper: HelperPair | null }

/**
 * Tries every way that is set up, at the same time: a packet for the PC's own network, and the home helper and Alexa for anywhere.
 * A packet sent on the wrong network looks the same as one that arrived, so it never hides that the others failed.
 */
export async function wakeHost(ways: Ways, send = { packet: sendPacket, alexa: triggerWake, helper: wakeWithHelper }): Promise<WakeResult> {
  const { mac, key, helper } = ways;
  if (mac === null && key === null && helper === null) return { ok: false, alexa: false, helper: false, error: "Set up a home helper or Alexa, or save the PC's MAC address, in Settings." };
  /** Null when it worked, undefined when it isn't set up. */
  const problem = (request: Promise<void> | null, who = "") => request?.then(() => null, (error: unknown) => who + (error instanceof Error ? error.message : "Couldn't send the wake request."));
  const [packet, alexa, helped] = await Promise.all([
    problem(mac === null ? null : send.packet(mac)),
    problem(key === null ? null : send.alexa(key), "Alexa: "),
    problem(helper === null ? null : send.helper(helper)),
  ]);
  const far = alexa === null || helped === null;
  return {
    ok: packet === null || far, alexa: alexa === null, helper: helped === null,
    error: far ? null : [helped, alexa].filter(Boolean).join(" ") || (packet ?? null),
  };
}
