import type { IpcMainInvokeEvent } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function isExpectedMainDocument(url: string, expected: string, hash = "#/"): boolean {
  try {
    const source = new URL(url);
    const allowed = new URL(expected);
    return source.protocol === allowed.protocol &&
      source.host === allowed.host &&
      source.pathname === allowed.pathname &&
      !source.username && !source.password &&
      source.hash === hash;
  } catch {
    return false;
  }
}

function isFrame(event: IpcMainInvokeEvent, ...hashes: string[]): boolean {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;
  const expected = process.env.ELECTRON_RENDERER_URL ?? pathToFileURL(join(__dirname, "../renderer/index.html")).href;
  return hashes.some((hash) => isExpectedMainDocument(frame.url, expected, hash));
}

export const isTrustedAppMainFrame = (event: IpcMainInvokeEvent) => isFrame(event, "#/");
export const isPopoverFrame = (event: IpcMainInvokeEvent) => isFrame(event, "#/popover");
/** The main window or the menu bar. For quick actions only: deleting and pairing stay in the main window. */
export const isTrustedAppFrame = (event: IpcMainInvokeEvent) => isFrame(event, "#/", "#/popover");
