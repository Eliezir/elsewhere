import { parsePairLink, type PhoneControl, type PhoneServer } from "@vmc/shared";
import QRCode from "qrcode";
import SERVER from "../../../../daemon/dist/elsewhere-phone.mjs?raw";
import { parsePhone, phoneScript } from "./phoneScript";
import { describeSshFailure, runSsh } from "./ssh";

export async function controlPhone({ target, action }: PhoneControl): Promise<PhoneServer> {
  const result = await runSsh(target, phoneScript(action, SERVER), { timeout: 40_000, maxOutputBytes: 100_000 });
  const parsed = result.code === 0 ? parsePhone(result.stdout) : null;
  if (!parsed) return { state: "unavailable", message: result.code === 0 ? "The PC sent an answer Elsewhere doesn't understand." : describeSshFailure(result) };
  if (parsed.state === "failed") return { state: "unavailable", message: parsed.message };
  if (action !== "code") return parsed.state === "off" ? { state: "off" } : { state: parsed.state, outdated: parsed.outdated };
  if (parsed.state !== "on") return { state: "unavailable", message: "The phone server isn't running. Check Tailscale in WSL, then turn phone access on again." };
  if (!parsed.link || !parsePairLink(parsed.link)) return { state: "unavailable", message: "Couldn't make a pairing code." };
  return { state: "on", outdated: parsed.outdated, code: await QRCode.toDataURL(parsed.link, { margin: 2, width: 480, errorCorrectionLevel: "M" }) };
}
