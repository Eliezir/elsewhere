import { app, BrowserWindow, clipboard, dialog, ipcMain, powerMonitor } from "electron";
import { IPC } from "@vmc/shared";
import { createPcPresenceService } from "./pcPresence";

import { isTrustedAppMainFrame } from "../trustedAppFrame";

export function registerPcPresence(): void {
  const service = createPcPresenceService(process.platform);
  ipcMain.handle(IPC.pcPresenceStatus, (event) => isTrustedAppMainFrame(event) ? service.status() : { status: "unsupported" });
  ipcMain.handle(IPC.pcPresenceEnable, (event) => isTrustedAppMainFrame(event) ? service.enable() : { status: "unsupported" });
  ipcMain.handle(IPC.pcPresenceDisable, (event) => isTrustedAppMainFrame(event) ? service.disable() : { status: "unsupported" });
  ipcMain.handle(IPC.pcPresenceManual, (event, state: unknown) => isTrustedAppMainFrame(event) ? service.setManual(state) : { status: "unsupported" });
  ipcMain.handle(IPC.pcPresenceCopyKey, async (event) => {
    if (!isTrustedAppMainFrame(event) || process.platform !== "win32") return false;
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (owner === null) return false;
    const copyForThisPairing = service.preparePairingKeyCopy();
    if (copyForThisPairing === null) return false;
    const { response } = await dialog.showMessageBox(owner, {
      type: "warning",
      message: "Copy the phone pairing key?",
      detail: "Paste it only into your own phone automation. Your Windows clipboard history or sync may retain it. Turning off phone reports revokes this key.",
      buttons: ["Cancel", "Copy key"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    return response === 1 && isTrustedAppMainFrame(event) && copyForThisPairing((key) => clipboard.writeText(key));
  });
  if (process.platform !== "win32") return;
  powerMonitor.on("suspend", () => service.reset(true));
  powerMonitor.on("resume", () => service.reset(false));
  app.once("will-quit", () => { void service.stop(); });
}
