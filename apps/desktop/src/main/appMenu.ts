import type { MenuItemConstructorOptions } from "electron";

/**
 * The Mac's menu. While Elsewhere keeps running in the menu bar, ⌘Q only puts the window away, as it says, so the ports and the
 * lights go on. Every other way to quit (this menu, the Dock, logging out, an installer) really quits.
 */
export function appMenu({ staysInMenuBar, settings, putAway }: { staysInMenuBar: boolean; settings: () => void; putAway: () => void }): MenuItemConstructorOptions[] {
  return [
    {
      label: "Elsewhere",
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Settings…", accelerator: "Command+,", click: settings },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        ...(staysInMenuBar ? [{ label: "Keep Running in Menu Bar", accelerator: "Command+Q", click: putAway }] : []),
        { role: "quit", label: "Quit Elsewhere", accelerator: staysInMenuBar ? "Option+Command+Q" : "Command+Q" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ];
}
