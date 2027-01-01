import { ALL_FEATURES, AppPrefsSchema, NEW_LOOK } from "@vmc/shared";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { isPackaged: false, setLoginItemSettings: vi.fn() } }));

const { hidesFromDock, keepsRunningInBackground } = await import("./prefs");

const NOTIFY = { notifyUnreachable: true, notifyDisk: true, notifyPorts: true, diskWarn: 80, features: ALL_FEATURES, scene: "forest" as const, ...NEW_LOOK };

describe("keepsRunningInBackground", () => {
  it("only hides the app when there is a menu bar icon to get back in through", () => {
    expect(keepsRunningInBackground({ startAtLogin: false, runInBackground: true, showInMenuBar: true, hideFromDock: false, ...NOTIFY })).toBe(true);
    expect(keepsRunningInBackground({ startAtLogin: false, runInBackground: true, showInMenuBar: false, hideFromDock: false, ...NOTIFY })).toBe(false);
    expect(keepsRunningInBackground({ startAtLogin: false, runInBackground: false, showInMenuBar: true, hideFromDock: false, ...NOTIFY })).toBe(false);
  });
});

it("keeps every feature on for settings saved before features could be turned off", () => {
  const saved = { startAtLogin: false, runInBackground: true, showInMenuBar: true };
  expect(AppPrefsSchema.parse(saved).features).toEqual(ALL_FEATURES);
  expect(AppPrefsSchema.parse({ ...saved, features: { lights: false } }).features).toEqual({ ...ALL_FEATURES, lights: false });
});

it("starts in the forest for settings saved before there were themes", () => {
  const saved = { startAtLogin: false, runInBackground: true, showInMenuBar: true };
  expect(AppPrefsSchema.parse(saved)).toMatchObject({ mode: "system", theme: "forest", scene: "forest" });
  expect(AppPrefsSchema.parse({ ...saved, mode: "dark", theme: "neon" })).toMatchObject({ mode: "dark", theme: "forest" });
});

describe("hidesFromDock", () => {
  it("needs the menu bar icon, otherwise nothing could reopen the app", () => {
    const base = { startAtLogin: false, runInBackground: true, hideFromDock: true, ...NOTIFY };
    expect(hidesFromDock({ ...base, showInMenuBar: true })).toBe(true);
    expect(hidesFromDock({ ...base, showInMenuBar: false })).toBe(false);
    expect(hidesFromDock({ ...base, hideFromDock: false, showInMenuBar: true })).toBe(false);
  });
});
