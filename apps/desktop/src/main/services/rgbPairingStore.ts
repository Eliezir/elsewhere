import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rgbOrigin } from "./rgbRelay";
import { sshRouteTarget } from "./rgbSshRoute";

const CODE = /^[A-Za-z0-9_-]{43}$/;

export interface RgbPair { origin: URL; code: string }

function readJson(file: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Written whole and readable only by this user, never half-saved. */
function writeJson(file: string, value: unknown): void {
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

function savedPair(value: unknown): RgbPair | null {
  if (!value || typeof value !== "object") return null;
  const { origin, code } = value as Record<string, unknown>;
  if (typeof origin !== "string" || typeof code !== "string" || !CODE.test(code)) return null;
  try {
    const url = new URL(origin);
    if (url.protocol === "ssh:") return sshRouteTarget(url) ? { origin: url, code } : null;
    const https = rgbOrigin(url.origin);
    return https ? { origin: https, code } : null;
  } catch {
    return null;
  }
}

/**
 * The Mac's pairings, one per PC profile. The code can only ask for Lights Off or Restore, and sits next
 * to the user's own SSH keys in protection: a file only they can read. The macOS keychain would ask for
 * the password after every update, because the app is not signed with a Developer ID.
 */
export function createRgbPairStore(file: string) {
  const pairs = new Map<string, RgbPair>();
  const saved = readJson(file);
  if (saved?.version === 1 && saved.pairs && typeof saved.pairs === "object") {
    for (const [profile, value] of Object.entries(saved.pairs)) {
      const pair = savedPair(value);
      if (pair) pairs.set(profile, pair);
    }
  }
  return {
    get: (profile: string): RgbPair | null => pairs.get(profile) ?? null,
    set(profile: string, pair: RgbPair | null): void {
      const before = pairs.get(profile);
      if (before?.code === pair?.code && before?.origin.href === pair?.origin.href) return;
      if (pair) pairs.set(profile, pair); else pairs.delete(profile);
      try {
        writeJson(file, { version: 1, pairs: Object.fromEntries([...pairs].map(([key, { origin, code }]) => [key, { origin: origin.href, code }])) });
      } catch { /* The pairing still works until the app quits. */ }
    },
  };
}

interface Encryption {
  isEncryptionAvailable(): boolean;
  encryptString(text: string): Buffer;
  decryptString(data: Buffer): string;
}

/** The code Windows expects from the paired Mac, encrypted for this Windows user. Never saved unencrypted. */
export function createRgbRelayStore(file: string, encryption: Encryption) {
  return {
    load(): string | null {
      const saved = readJson(file);
      if (saved?.version !== 1 || typeof saved.code !== "string") return null;
      try {
        const code = encryption.decryptString(Buffer.from(saved.code, "base64"));
        return CODE.test(code) ? code : null;
      } catch {
        return null;
      }
    },
    save(code: string): boolean {
      try {
        if (!encryption.isEncryptionAvailable()) return false;
        writeJson(file, { version: 1, code: encryption.encryptString(code).toString("base64") });
        return true;
      } catch {
        return false;
      }
    },
    clear(): void {
      rmSync(file, { force: true });
    },
  };
}
