import { RGB_RELAY_PORT, type RgbAction, type RgbPhoneLights } from "@vmc/shared/rgb";

const KEY = /^[A-Za-z0-9_-]{43}$/;
/** In WSL, readable only by its user. Windows makes a new key each time Elsewhere opens. */
export const LIGHTS_KEY_FILE = ".vmc/lights-key";

/** Runs in WSL with the key on standard input, so it's never in a process's arguments. */
export const saveKeyScript = (key: string) => `umask 077
mkdir -p "$HOME/.vmc" && cat > "$HOME/${LIGHTS_KEY_FILE}.tmp" <<'ELSEWHERE' && mv "$HOME/${LIGHTS_KEY_FILE}.tmp" "$HOME/${LIGHTS_KEY_FILE}" && echo "@@SAVED"
${key}
ELSEWHERE
`;

/** Runs in WSL. Asks Windows' own curl.exe to call the relay, which only listens on Windows itself. */
export function phoneLightsScript(operation: RgbAction | "status"): string {
  return String.raw`curl_exe=/mnt/c/Windows/System32/curl.exe
key=$(cat "$HOME/${LIGHTS_KEY_FILE}" 2>/dev/null)
if [ -z "$key" ] || [ ! -x "$curl_exe" ]; then echo '@@LIGHTS none'; exit 0; fi
printf 'Authorization: Bearer %s\n' "$key" |
  "$curl_exe" -sS --max-time 8 --noproxy '*' -X POST -H @- -o - -w '\n@@LIGHTS %{http_code}\n' \
  'http://127.0.0.1:${RGB_RELAY_PORT}/elsewhere-rgb/v1/phone/${operation}' 2>/dev/null
exit 0
`;
}

export type PhoneLightsReply = { code: "none" | "closed" | "failed" } | { code: 200 | 409; lights: RgbPhoneLights };

export function parsePhoneLights(output: string): PhoneLightsReply {
  const text = output.replace(/\r/g, "");
  const code = /^@@LIGHTS (\w+)$/m.exec(text)?.[1];
  if (code === "none") return { code };
  // Nothing listens, or another copy of Elsewhere made a newer key.
  if (code === "000" || code === "403") return { code: "closed" };
  if (code !== "200" && code !== "409") return { code: "failed" };
  try {
    const { setUp, work, last } = JSON.parse(text.slice(0, text.indexOf("@@LIGHTS"))) as Record<string, unknown>;
    if (typeof setUp !== "boolean" || typeof work !== "boolean") return { code: "failed" };
    return { code: code === "200" ? 200 : 409, lights: { setUp, work, last: last === "off" || last === "restore" ? last : null } };
  } catch {
    return { code: "failed" };
  }
}

/** Keeps trying until WSL has the key: it may not be running yet when Elsewhere opens. */
export function createKeyPublisher(deps: { running: () => Promise<boolean>; shell: (script: string) => Promise<string> }) {
  let saved = false;
  let busy = false;
  return async (key: string): Promise<boolean> => {
    if (saved || busy || !KEY.test(key)) return saved;
    busy = true;
    try {
      // Asking a stopped WSL would start it.
      if (await deps.running()) saved = (await deps.shell(saveKeyScript(key))).includes("@@SAVED");
    } catch { /* Tried again on the next call. */ } finally {
      busy = false;
    }
    return saved;
  };
}
