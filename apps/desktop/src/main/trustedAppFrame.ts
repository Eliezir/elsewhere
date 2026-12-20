import type { IpcMainInvokeEvent } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function isExpectedMainDocument(url: string, expected: string): boolean {
  try {
    const source = new URL(url);
    const allowed = new URL(expected);
    return source.protocol === allowed.protocol &&
      source.host === allowed.host &&
      source.pathname === allowed.pathname &&
      !source.username && !source.password &&
      source.hash === "#/";
  } catch {
    return false;
  }
}

export function isTrustedAppMainFrame(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;
  const expected = process.env.ELECTRON_RENDERER_URL ?? pathToFileURL(join(__dirname, "../renderer/index.html")).href;
  return isExpectedMainDocument(frame.url, expected);
}
