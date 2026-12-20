import type { MenuItemConstructorOptions } from "electron";

export function trayMenu(open: (section: string) => void, quit: () => void): MenuItemConstructorOptions[] {
  return [
    { label: "Open Elsewhere", click: () => open("overview") },
    { label: "Open Dev Preview", click: () => open("devPreview") },
    { label: "Review storage", click: () => open("storage") },
    { label: "Settings…", accelerator: "CommandOrControl+,", click: () => open("settings") },
    { type: "separator" },
    { label: "Quit Elsewhere", click: quit },
  ];
}
