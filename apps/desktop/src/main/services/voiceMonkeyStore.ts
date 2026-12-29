import { chmodSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { WakeKey } from "@vmc/shared/voice-monkey";

/**
 * The Voice Monkey key for each PC profile, in a file only this user can read, like the lights pairing.
 * The macOS keychain would ask for the password after every update, because the app has no Developer ID.
 */
export function createVoiceMonkeyStore(file: string) {
  const keys = new Map<string, WakeKey>();
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown; keys?: Record<string, Partial<WakeKey> | null> } | null;
    if (saved?.version === 1) {
      for (const [profile, key] of Object.entries(saved.keys ?? {})) {
        if (typeof key?.device === "string" && typeof key.token === "string") keys.set(profile, { device: key.device, token: key.token });
      }
    }
  } catch { /* Nothing saved yet, or not readable: it can be set up again. */ }

  const write = () => {
    const tmp = file + ".tmp";
    writeFileSync(tmp, JSON.stringify({ version: 1, keys: Object.fromEntries(keys) }), { encoding: "utf8", mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  };
  return {
    get: (profile: string): WakeKey | null => keys.get(profile) ?? null,
    set(profile: string, key: WakeKey): void {
      keys.set(profile, key);
      write();
    },
    remove(profile: string): void {
      if (keys.delete(profile)) write();
    },
  };
}
