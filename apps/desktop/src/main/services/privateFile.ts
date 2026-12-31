import { chmodSync, readFileSync, renameSync, writeFileSync } from "node:fs";

/**
 * Secrets go in files only this user can read. The macOS keychain would ask for the password after every update,
 * because the app has no Developer ID.
 */
export function writePrivate(file: string, value: unknown): void {
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

export function readPrivate(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // Nothing saved yet, or not readable: it can be set up again.
    return null;
  }
}

/** One secret for each PC profile. */
export function createProfileStore<T>(file: string, parse: (saved: unknown) => T | null) {
  const keys = new Map<string, T>();
  const saved = readPrivate(file) as { version?: unknown; keys?: Record<string, unknown> } | null;
  if (saved?.version === 1) {
    for (const [profile, value] of Object.entries(saved.keys ?? {})) {
      const key = parse(value);
      if (key !== null) keys.set(profile, key);
    }
  }
  const write = () => writePrivate(file, { version: 1, keys: Object.fromEntries(keys) });
  return {
    get: (profile: string): T | null => keys.get(profile) ?? null,
    set(profile: string, key: T): void {
      keys.set(profile, key);
      write();
    },
    remove(profile: string): void {
      if (keys.delete(profile)) write();
    },
  };
}
