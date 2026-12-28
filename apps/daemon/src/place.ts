import { isIPv6 } from "node:net";
import type { PhoneStatus } from "@vmc/shared/phone";
import { runLocal } from "../../desktop/src/main/services/ssh";

const hostOf = (address: string) => address.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd]|fe80:)/i.test(ip);
/** One home has one public IPv4, and one /64 of IPv6. */
const networkOf = (ip: string) => (isIPv6(ip) ? ip.split(":").slice(0, 4).join(":").toLowerCase() : ip);

interface TailscaleStatus {
  Self?: { Addrs?: string[] | null };
  Peer?: Record<string, { TailscaleIPs?: string[] | null; CurAddr?: string }> | null;
}

/**
 * Whether a phone is on the PC's own network, from the address Tailscale reaches it at.
 * Null when Tailscale goes through a relay, which says nothing about where the phone is.
 */
export function placeOf(status: TailscaleStatus, phone: string): PhoneStatus["phone"] {
  const peer = Object.values(status.Peer ?? {}).find((p) => p.TailscaleIPs?.includes(phone));
  if (!peer?.CurAddr) return null;
  const at = hostOf(peer.CurAddr);
  if (isPrivate(at)) return "home";
  return (status.Self?.Addrs ?? []).some((own) => networkOf(hostOf(own)) === networkOf(at)) ? "home" : "away";
}

export async function placeOfPhone(remoteAddress: string | undefined): Promise<PhoneStatus["phone"]> {
  if (!remoteAddress) return null;
  try {
    const { code, stdout } = await runLocal("tailscale", ["status", "--json"], { timeout: 3_000, maxOutputBytes: 2_000_000 });
    return code === 0 ? placeOf(JSON.parse(stdout) as TailscaleStatus, remoteAddress.replace(/^::ffff:/, "")) : null;
  } catch {
    return null;
  }
}
