import * as Network from "expo-network";
import { tailscaleOn, type Net } from "./state";

/** While Tailscale is on, Android routes the app through it, so this is the phone's Tailscale address. */
export const ownAddress = (): Promise<string> => Network.getIpAddressAsync().catch(() => "");

/** Why the PC may not be answering, from this phone's side. `known` is the phone's Tailscale address from when the PC did answer. */
export async function readNet(known: string | null): Promise<Net> {
  const [state, ip] = await Promise.all([Network.getNetworkStateAsync().catch(() => null), ownAddress()]);
  const mobile = state?.type === Network.NetworkStateType.CELLULAR;
  const tailscale = tailscaleOn(ip, known, mobile);
  if (state?.isConnected === false) return { internet: false, tailscale, mobile };
  return { internet: state?.isInternetReachable === true || (await reaches()), tailscale, mobile };
}

/** Android can say a VPN has no internet when it does, so this asks the page Android itself uses. */
async function reaches(): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 4_000);
  return fetch("https://connectivitycheck.gstatic.com/generate_204", { signal: abort.signal }).then((r) => r.status === 204, () => false).finally(() => clearTimeout(timer));
}
