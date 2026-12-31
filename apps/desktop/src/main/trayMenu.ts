import type { Features } from "@vmc/shared";
import type { MenuItemConstructorOptions } from "electron";

export function trayMenu(features: Features, open: (section: string) => void, quit: () => void): MenuItemConstructorOptions[] {
  return [
    { label: "Open Elsewhere", click: () => open("overview") },
    ...(features.devPreview ? [{ label: "Open Dev Preview", click: () => open("devPreview") }] : []),
    ...(features.cleanup ? [{ label: "Review storage", click: () => open("storage") }] : []),
    { label: "Settings…", accelerator: "CommandOrControl+,", click: () => open("settings") },
    { type: "separator" },
    { label: "Quit Elsewhere", click: quit },
  ];
}
