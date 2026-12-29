import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import type { WakeResult } from "@vmc/shared";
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
async function sendPacket(mac: string): Promise<void> {
  const packet = magicPacket(mac);
  if (packet === null) throw new Error("That MAC address isn't valid.");
  const targets = broadcastAddresses(networkInterfaces());
  const results = await Promise.all(targets.flatMap((address) => PORTS.map((port) => sendOnce(packet, address, port))));
  if (!results.some(Boolean)) throw new Error("Couldn't send the wake packet. Is this Mac on a network?");
}

/**
 * Tries every way that is set up, at the same time: a packet for the PC's own network and Alexa for anywhere.
 * A packet sent on the wrong network looks the same as one that arrived, so Alexa's problem is always reported.
 */
export async function wakeHost(ways: { mac: string | null; key: WakeKey | null }, send = { packet: sendPacket, alexa: triggerWake }): Promise<WakeResult> {
  if (ways.mac === null && ways.key === null) return { ok: false, alexa: false, error: "Set up Wake with Alexa or save the PC's MAC address in Settings." };
  const attempt = (request: Promise<void> | null) => request?.then(() => null, (error: unknown) => (error instanceof Error ? error.message : "Couldn't send the wake request.")) ?? undefined;
  const [packet, alexa] = await Promise.all([
    attempt(ways.mac === null ? null : send.packet(ways.mac)),
    attempt(ways.key === null ? null : send.alexa(ways.key)),
  ]);
  return { ok: packet === null || alexa === null, alexa: alexa === null, error: alexa ?? (alexa === null ? null : packet ?? null) };
}
