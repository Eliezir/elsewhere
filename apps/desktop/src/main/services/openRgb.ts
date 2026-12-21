import { execFile } from "node:child_process";
import { lstat, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join, win32 } from "node:path";
import {
  RGB_ACTIONS, RGB_PICK_TARGETS, type RgbAction, type RgbPickTarget, type RgbResult, type RgbStatus,
} from "@vmc/shared/rgb";

interface FileInfo {
  isFile(): boolean;
  isSymbolicLink(): boolean;
}

interface OpenRgbDependencies {
  platform: string;
  pick?: (kind: RgbPickTarget) => Promise<string | null>;
  isDriveAllowed?: (path: string) => boolean;
  inspect: (path: string) => Promise<FileInfo>;
  canonical: (path: string) => Promise<string>;
  run: (executable: string, args: readonly string[]) => Promise<void>;
  /** Remembers the chosen files across restarts. Saved paths are validated again before use. */
  store?: { load(): Promise<unknown>; save(selection: Partial<Record<RgbPickTarget, string>>): Promise<void> };
}

function isLocalPath(kind: RgbPickTarget, path: string): boolean {
  if (!/^[a-z]:\\/i.test(path) || /[:<>?"*|]/u.test(path.slice(2)) || [...path].some((ch) => ch.charCodeAt(0) < 32) || path.length > 1024) return false;
  if (win32.normalize(path) !== path) return false;
  // No ADS, UNC/extended namespace, or Win32 aliases through trailing dots or spaces.
  if (path.slice(3).split("\\").some((part) => part.length === 0 || /[. ]$/.test(part))) return false;
  const name = win32.basename(path).toLowerCase();
  return kind === "executable" ? name === "openrgb.exe" : name.endsWith(".orp");
}

export function createOpenRgbControl(deps: OpenRgbDependencies) {
  const supported = deps.platform === "win32";
  const selected: Partial<Record<RgbPickTarget, string>> = {};
  let lastRequest: RgbAction | null = null;
  let pending = false;
  let generation = 0;

  async function validate(kind: RgbPickTarget, path: string): Promise<string | null> {
    if (!isLocalPath(kind, path) || deps.isDriveAllowed?.(path) === false) return null;
    try {
      const [stat, real] = await Promise.all([deps.inspect(path), deps.canonical(path)]);
      if (!stat.isFile() || stat.isSymbolicLink() || !isLocalPath(kind, real) || real.toLowerCase() !== path.toLowerCase()) return null;
      return real;
    } catch {
      return null;
    }
  }

  function get(): RgbStatus {
    return {
      supported,
      configured: { executable: selected.executable !== undefined, off: selected.off !== undefined, restore: selected.restore !== undefined },
      lastRequest,
    };
  }

  function result(status: RgbResult["status"]): RgbResult {
    return { status, state: get() };
  }

  async function choose(input: unknown, pick = deps.pick): Promise<RgbResult> {
    if (!supported) return result("unsupported");
    if (!pick || !RGB_PICK_TARGETS.includes(input as RgbPickTarget)) return result("invalid-selection");
    if (pending) return result("busy");
    const kind = input as RgbPickTarget;
    const started = generation;
    pending = true;
    try {
      const file = await pick(kind);
      if (!file || generation !== started) return result("cancelled");
      const resolved = await validate(kind, file);
      if (!resolved) return result("invalid-selection");
      if (generation !== started) return result("cancelled");
      if (kind !== "executable" && selected[kind === "off" ? "restore" : "off"]?.toLowerCase() === resolved.toLowerCase()) {
        return result("invalid-selection");
      }
      selected[kind] = resolved;
      lastRequest = null;
      void deps.store?.save({ ...selected }).catch(() => undefined);
      return result("updated");
    } catch {
      return result("invalid-selection");
    } finally {
      pending = false;
    }
  }

  function clear(): RgbResult {
    if (!supported) return result("unsupported");
    generation++;
    for (const kind of RGB_PICK_TARGETS) delete selected[kind];
    lastRequest = null;
    void deps.store?.save({}).catch(() => undefined);
    return result("updated");
  }

  async function apply(input: unknown, stillAllowed: () => boolean = () => true): Promise<RgbResult> {
    if (!supported) return result("unsupported");
    if (!RGB_ACTIONS.includes(input as RgbAction)) return result("invalid-selection");
    if (pending) return result("busy");
    const action = input as RgbAction;
    const exe = selected.executable;
    const profile = selected[action];
    if (!exe || !profile || !selected[action === "off" ? "restore" : "off"]) return result("not-configured");
    const started = generation;
    pending = true;
    try {
      const [checkedExe, checkedProfile] = await Promise.all([validate("executable", exe), validate(action, profile)]);
      if (!checkedExe || !checkedProfile) return result("invalid-selection");
      if (generation !== started || !stillAllowed()) return result("cancelled");
      // The renderer and remote callers cannot supply program arguments or paths.
      await deps.run(checkedExe, ["--profile", checkedProfile]);
      if (generation !== started) return result("cancelled");
      lastRequest = action;
      return result("requested");
    } catch {
      return result("command-failed");
    } finally {
      pending = false;
    }
  }
  /** Loads saved files once at startup. Anything moved, linked or no longer valid is dropped. */
  async function restoreSaved(): Promise<void> {
    if (!supported || !deps.store) return;
    const started = generation;
    let saved: unknown;
    try { saved = await deps.store.load(); } catch { return; }
    if (!saved || typeof saved !== "object") return;
    const found: Partial<Record<RgbPickTarget, string>> = {};
    for (const kind of RGB_PICK_TARGETS) {
      const path = (saved as Record<string, unknown>)[kind];
      if (typeof path === "string") {
        const valid = await validate(kind, path);
        if (valid) found[kind] = valid;
      }
    }
    if (found.off && found.restore && found.off.toLowerCase() === found.restore.toLowerCase()) delete found.restore;
    // Clearing while loading wins, and a file chosen while loading is never replaced.
    if (generation !== started) return;
    for (const kind of RGB_PICK_TARGETS) if (selected[kind] === undefined && found[kind]) selected[kind] = found[kind];
  }
  return { get, choose, clear, apply, restoreSaved };
}

export function createNativeOpenRgbControl(platform: string, userData: string) {
  const systemDrive = win32.parse(process.env.SystemRoot ?? "").root.toLowerCase();
  const file = join(userData, "openrgb-setup.json");
  const control = createOpenRgbControl({
    platform, inspect: lstat, canonical: realpath,
    store: {
      load: async () => JSON.parse(await readFile(file, "utf8")) as unknown,
      save: async (selection) => {
        await writeFile(file + ".tmp", JSON.stringify({ version: 1, ...selection }), { encoding: "utf8", mode: 0o600 });
        await rename(file + ".tmp", file);
      },
    },
    isDriveAllowed: (path) => Boolean(systemDrive) && win32.parse(path).root.toLowerCase() === systemDrive,
    run: (exe, args) => new Promise((resolve, reject) => {
      execFile(exe, [...args], { shell: false, windowsHide: true, timeout: 15_000, maxBuffer: 64 * 1024 },
        (error) => { if (error) reject(error); else resolve(); });
    }),
  });
  void control.restoreSaved();
  return control;
}
