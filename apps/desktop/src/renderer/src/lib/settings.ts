import { ALL_FEATURES, FeaturesSchema, LookSchema, NEW_LOOK, type AppPrefs, type Features, type Look, type SceneId, type Town, TownSchema } from "@vmc/shared";
import { useCallback, useSyncExternalStore } from "react";
import { syncActive } from "./hosts";

export interface HostProfile {
  id: string;
  name: string;
  host: string;
  user: string;
  vmRepos: string;
  mac: string;
  kind?: "vm" | "pc";
  enabled?: boolean;
}

export interface Settings extends Look {
  host: string;
  user: string;
  daemonPort: number;
  macRepos: string;
  vmRepos: string;
  hosts: HostProfile[];
  activeHostId: string;
  diskWarn: number;
  staleDays: number;
  shutdownIdle: number;
  shutdownGrace: number;
  shutdownMode: "shutdown" | "sleep";
  notifyUnreachable: boolean;
  notifyDisk: boolean;
  notifyPorts: boolean;
  startAtLogin: boolean;
  showInMenuBar: boolean;
  hideFromDock: boolean;
  runInBackground: boolean;
  autoForward: boolean;
  features: Features;
  /** Whose sky the Weather theme follows. */
  town: Town | null;
  /** The first steps are done, or were never needed. */
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  host: "",
  user: "dev",
  daemonPort: 7420,
  macRepos: "",
  vmRepos: "",
  hosts: [],
  activeHostId: "default",
  diskWarn: 80,
  staleDays: 30,
  shutdownIdle: 20,
  shutdownGrace: 120,
  shutdownMode: "shutdown",
  notifyUnreachable: true,
  notifyDisk: true,
  notifyPorts: true,
  startAtLogin: false,
  showInMenuBar: true,
  hideFromDock: false,
  runInBackground: true,
  autoForward: true,
  features: ALL_FEATURES,
  ...NEW_LOOK,
  town: null,
  onboarded: false,
};

/** The settings the main process needs. */
export function prefsOf({ startAtLogin, runInBackground, showInMenuBar, hideFromDock, notifyUnreachable, notifyDisk, notifyPorts, diskWarn, features, mode, theme }: Settings, scene: SceneId): AppPrefs {
  return { startAtLogin, runInBackground, showInMenuBar, hideFromDock, notifyUnreachable, notifyDisk, notifyPorts, diskWarn, features, mode, theme, scene };
}

export function splitLines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

const KEY = "vmc:settings";
const listeners = new Set<() => void>();

export function parseSettings(raw: string | null): Settings {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== "object" || parsed === null) return DEFAULT_SETTINGS;
    const saved = parsed as Partial<Settings>;
    const features = FeaturesSchema.safeParse(saved.features);
    return { ...DEFAULT_SETTINGS, onboarded: true, ...saved, features: features.success ? features.data : ALL_FEATURES, ...LookSchema.parse(saved), town: TownSchema.nullable().catch(null).parse(saved.town ?? null) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function load(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current = load();

// The menu bar and the main panel live in separate Electron renderers.
if (typeof window !== "undefined" && window.location.hash === "#/popover") {
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY && event.key !== null) return;
    current = load();
    listeners.forEach((listener) => listener());
  });
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function snapshot(): Settings {
  return current;
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const settings = useSyncExternalStore(subscribe, snapshot);
  const update = useCallback((patch: Partial<Settings>) => {
    current = syncActive({ ...current, ...patch });
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      return;
    } finally {
      listeners.forEach((listener) => listener());
    }
  }, []);
  return [settings, update];
}
