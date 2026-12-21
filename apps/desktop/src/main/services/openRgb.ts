import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RGB_ACTIONS, type RgbAction, type RgbResult, type RgbServerState, type RgbStatus } from "@vmc/shared/rgb";
import { OpenRgbServerFailure, isProfileName, listOpenRgbProfiles, loadOpenRgbProfile } from "./openRgbServer";

interface OpenRgbDependencies {
  platform: string;
  /** Profile names saved in OpenRGB, read from its local server. */
  list: () => Promise<string[]>;
  /** Loads a profile by name; false when OpenRGB no longer has it. */
  load: (name: string) => Promise<boolean>;
  /** Remembers the chosen profile names across restarts. They are checked against OpenRGB again before use. */
  store?: { load(): Promise<unknown>; save(selection: Partial<Record<RgbAction, string>>): Promise<void> };
}

function serverState(error: unknown): RgbServerState {
  return error instanceof OpenRgbServerFailure && error.kind === "unsupported" ? "unsupported" : "unreachable";
}

export function createOpenRgbControl(deps: OpenRgbDependencies) {
  const supported = deps.platform === "win32";
  const selected: Partial<Record<RgbAction, string>> = {};
  let profiles: string[] = [];
  let server: RgbServerState = "unknown";
  let lastRequest: RgbAction | null = null;
  let pending = false;
  let generation = 0;

  function snapshot(): RgbStatus {
    return {
      supported,
      server,
      profiles: [...profiles],
      selected: { off: selected.off ?? null, restore: selected.restore ?? null },
      configured: selected.off !== undefined && selected.restore !== undefined,
      lastRequest,
    };
  }

  function result(status: RgbResult["status"]): RgbResult {
    return { status, state: snapshot() };
  }

  /** Re-reads OpenRGB's profile list. A missing server keeps the saved choice; it is checked again on use. */
  async function refresh(): Promise<RgbStatus> {
    if (!supported) return snapshot();
    try {
      profiles = await deps.list();
      server = "ready";
    } catch (error) {
      profiles = [];
      server = serverState(error);
    }
    return snapshot();
  }

  async function choose(role: unknown, name: unknown): Promise<RgbResult> {
    if (!supported) return result("unsupported");
    if (!RGB_ACTIONS.includes(role as RgbAction) || !isProfileName(name)) return result("invalid-selection");
    if (pending) return result("busy");
    const action = role as RgbAction;
    const started = generation;
    pending = true;
    try {
      await refresh();
      if (server !== "ready") return result("server-unavailable");
      if (!profiles.includes(name) || selected[action === "off" ? "restore" : "off"] === name) return result("invalid-selection");
      if (generation !== started) return result("cancelled");
      selected[action] = name;
      lastRequest = null;
      void deps.store?.save({ ...selected }).catch(() => undefined);
      return result("updated");
    } finally {
      pending = false;
    }
  }

  function clear(): RgbResult {
    if (!supported) return result("unsupported");
    generation++;
    for (const action of RGB_ACTIONS) delete selected[action];
    lastRequest = null;
    void deps.store?.save({}).catch(() => undefined);
    return result("updated");
  }

  async function apply(input: unknown, stillAllowed: () => boolean = () => true): Promise<RgbResult> {
    if (!supported) return result("unsupported");
    if (!RGB_ACTIONS.includes(input as RgbAction)) return result("invalid-selection");
    if (pending) return result("busy");
    const action = input as RgbAction;
    const profile = selected[action];
    if (!profile || !selected[action === "off" ? "restore" : "off"]) return result("not-configured");
    const started = generation;
    if (!stillAllowed()) return result("cancelled");
    pending = true;
    try {
      // Callers only pick the action; the profile name comes from this PC's saved setup.
      const loaded = await deps.load(profile);
      server = "ready";
      if (!loaded) return result("invalid-selection");
      if (generation !== started) return result("cancelled");
      lastRequest = action;
      return result("requested");
    } catch (error) {
      server = serverState(error);
      return result("server-unavailable");
    } finally {
      pending = false;
    }
  }

  /** Loads the saved names once at startup. Anything malformed or duplicated is dropped. */
  async function restoreSaved(): Promise<void> {
    if (!supported || !deps.store) return;
    const started = generation;
    let saved: unknown;
    try { saved = await deps.store.load(); } catch { return; }
    if (!saved || typeof saved !== "object" || (saved as { version?: unknown }).version !== 2) return;
    const found: Partial<Record<RgbAction, string>> = {};
    for (const action of RGB_ACTIONS) {
      const name = (saved as Record<string, unknown>)[action];
      if (isProfileName(name)) found[action] = name;
    }
    if (found.off && found.off === found.restore) delete found.restore;
    // Clearing while loading wins, and a profile chosen while loading is never replaced.
    if (generation !== started) return;
    for (const action of RGB_ACTIONS) if (selected[action] === undefined && found[action]) selected[action] = found[action];
  }

  return { get: snapshot, refresh, choose, clear, apply, restoreSaved };
}

export function createNativeOpenRgbControl(platform: string, userData: string) {
  const file = join(userData, "openrgb-setup.json");
  const control = createOpenRgbControl({
    platform,
    list: () => listOpenRgbProfiles(),
    load: (name) => loadOpenRgbProfile(name),
    store: {
      load: async () => JSON.parse(await readFile(file, "utf8")) as unknown,
      save: async (selection) => {
        await writeFile(file + ".tmp", JSON.stringify({ version: 2, ...selection }), { encoding: "utf8", mode: 0o600 });
        await rename(file + ".tmp", file);
      },
    },
  });
  return { ...control, /** Settles once the saved setup is loaded. */ ready: control.restoreSaved() };
}
