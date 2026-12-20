import type { LocalAppCacheClear, LocalAppCacheSize } from "@vmc/shared";

interface AppHttpCache {
  getCacheSize(): Promise<number>;
  clearCache(): Promise<void>;
}

/**
 * This controller only accepts the app's own Chromium HTTP cache adapter.
 * It receives no filesystem path or network/WSL target from the renderer.
 */
export function createLocalAppCache(platform: string, cache: () => AppHttpCache) {
  let clearing = false;

  async function readBytes(adapter: AppHttpCache): Promise<number> {
    const count = await adapter.getCacheSize();
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("The app's cache size could not be verified.");
    return count;
  }

  async function inspect(): Promise<LocalAppCacheSize> {
    if (platform !== "win32") return { status: "unsupported" };
    try {
      return { status: "ready", bytes: await readBytes(cache()) };
    } catch {
      return { status: "unavailable" };
    }
  }

  async function clear(
    confirm: (bytes: number) => Promise<boolean>,
    authorized: () => boolean,
  ): Promise<LocalAppCacheClear> {
    if (platform !== "win32" || !authorized()) return { status: "unsupported" };
    if (clearing) return { status: "busy" };
    clearing = true;
    let attempted = false;
    let completed = false;
    try {
      const adapter = cache();
      const measured = await readBytes(adapter);
      if (!authorized()) return { status: "cancelled" };
      if (measured === 0) return { status: "empty" };
      if (!await confirm(measured) || !authorized()) return { status: "cancelled" };
      // Cache stats can change while the native dialog is open. Measure the scope
      // again, then check requester liveness immediately before the native call.
      const beforeBytes = await readBytes(adapter);
      if (!authorized()) return { status: "cancelled" };
      if (beforeBytes === 0) return { status: "empty" };
      attempted = true;
      await adapter.clearCache();
      completed = true;
      return { status: "cleared", beforeBytes, remainingBytes: await readBytes(adapter) };
    } catch {
      return { status: completed ? "cleared-unmeasured" : attempted ? "unverified" : "unavailable" };
    } finally {
      clearing = false;
    }
  }

  return { inspect, clear };
}
