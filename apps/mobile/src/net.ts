import { isTailscaleHost } from "@vmc/shared/phone";
import * as Network from "expo-network";
import type { Net } from "./state";

/**
 * Why the PC may not be answering, from this phone's side.
 * While Tailscale is on, Android routes the app through it, so the phone's own address is a Tailscale one.
 * Some mobile carriers hand out addresses from the same range. There, "Tailscale is off" shows as "no answer".
 */
export async function readNet(): Promise<Net> {
  const [state, ip] = await Promise.all([Network.getNetworkStateAsync().catch(() => null), Network.getIpAddressAsync().catch(() => "")]);
  if (state?.isConnected === false) return { internet: false, tailscale: isTailscaleHost(ip) };
  return { internet: state?.isInternetReachable === true || (await reaches()), tailscale: isTailscaleHost(ip) };
}

/** Android can say a VPN has no internet when it does, so this asks the page Android itself uses. */
async function reaches(): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 4_000);
  return fetch("https://connectivitycheck.gstatic.com/generate_204", { signal: abort.signal }).then((r) => r.status === 204, () => false).finally(() => clearTimeout(timer));
}
