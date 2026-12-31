import type { FoundMac, VmTarget } from "@vmc/shared";
import { describeSshFailure, runSsh } from "./ssh";

/** The network card Windows uses now, a cable before Wi-Fi. Virtual ones can't wake a PC. */
export const MAC_SCRIPT = `/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -NonInteractive -Command 'Get-NetAdapter -Physical | Where-Object Status -eq "Up" | Sort-Object { $_.MediaType -ne "802.3" } | Select-Object -First 1 | ForEach-Object { "@@MAC " + $_.MacAddress + " " + ($_.MediaType -eq "802.3") }' </dev/null
`;

export function parseMac(output: string): { mac: string; wired: boolean } | null {
  const found = /@@MAC ((?:[0-9A-F]{2}-){5}[0-9A-F]{2}) (True|False)/i.exec(output);
  return found?.[1] ? { mac: found[1].replaceAll("-", ":").toLowerCase(), wired: found[2]?.toLowerCase() === "true" } : null;
}

export async function findMac(target: VmTarget): Promise<FoundMac> {
  const result = await runSsh(target, MAC_SCRIPT, { timeout: 25_000, maxOutputBytes: 10_000 });
  const found = parseMac(result.stdout);
  if (found) return { ok: true, ...found };
  return { ok: false, error: result.code === 0 ? "Windows didn't say which network card it uses." : describeSshFailure(result) };
}
