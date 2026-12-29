import { RGB_RELAY_PORT, type RgbRemoteOperation } from "@vmc/shared/rgb";
import { VmTargetSchema, type VmTarget } from "@vmc/shared";
import { answeredLights, type RelayResponse } from "./rgbRelay";
import { runSsh, type SshResult } from "./ssh";

const CODE = /^[A-Za-z0-9_-]{43}$/;
const OPERATIONS: readonly RgbRemoteOperation[] = ["connect", "heartbeat", "disconnect", "off", "restore"];

/** An SSH route to the selected Windows PC, written as a URL so the client can compare routes. */
export function sshRoute(target: VmTarget): URL | null {
  if (!VmTargetSchema.safeParse(target).success) return null;
  try {
    return new URL(`ssh://${encodeURIComponent(target.user)}@${target.host}/`);
  } catch {
    return null;
  }
}

export function sshRouteTarget(route: URL): VmTarget | null {
  if (route.protocol !== "ssh:") return null;
  const target = { host: route.hostname, user: decodeURIComponent(route.username) };
  return VmTargetSchema.safeParse(target).success ? target : null;
}

/**
 * Asks Windows' own curl.exe, through WSL interop, to call the relay on Windows loopback.
 * The pairing code goes into curl's headers through stdin from a shell builtin, so it never
 * appears in any process's arguments on WSL or Windows.
 */
export function rgbSshScript(token: string, operation: RgbRemoteOperation, session: string): string | null {
  if (!CODE.test(token) || !OPERATIONS.includes(operation) || (session !== "" && !CODE.test(session))) return null;
  return String.raw`
curl_exe=/mnt/c/Windows/System32/curl.exe
if [ ! -x "$curl_exe" ]; then echo '@@RGB no-windows'; exit 0; fi
printf 'Authorization: Bearer %s\nx-elsewhere-rgb-session: %s\n' '${token}' '${session}' |
  "$curl_exe" -sS --max-time 6 --noproxy '*' -X POST -H @- -o - -w '\n@@CODE %{http_code}\n' \
  'http://127.0.0.1:${RGB_RELAY_PORT}/elsewhere-rgb/v1/${operation}' 2>/dev/null
echo '@@RGB done'
`;
}

export function interpretRgbSsh(result: SshResult, operation: RgbRemoteOperation): RelayResponse {
  if (result.code !== 0) return { code: 409 };
  const lines = result.stdout.replace(/\r/g, "").split("\n");
  const status = lines.map((line) => /^@@CODE (\d{3})$/.exec(line)?.[1]).find(Boolean);
  if (status === "403") return { code: 403 };
  if (status !== "200") return { code: 409 };
  const body = lines.slice(0, lines.findIndex((line) => line.startsWith("@@CODE "))).join("\n").trim();
  try {
    const decoded: unknown = JSON.parse(body);
    if (operation !== "connect") return { code: 200, ...answeredLights(decoded) };
    if (decoded && typeof decoded === "object" && "session" in decoded && typeof decoded.session === "string" && CODE.test(decoded.session)) {
      return { code: 200, session: decoded.session, ...answeredLights(decoded) };
    }
  } catch { /* Only accept the documented result. */ }
  return { code: operation === "connect" ? 409 : 200 };
}

export async function requestRgbOverSsh(route: URL, token: string, operation: RgbRemoteOperation, session = "", probe = runSsh): Promise<RelayResponse> {
  const target = sshRouteTarget(route);
  const script = rgbSshScript(token, operation, session);
  if (!target || !script) return { code: 403 };
  return interpretRgbSsh(await probe(target, script, { timeout: 12_000, maxOutputBytes: 4096 }), operation);
}
