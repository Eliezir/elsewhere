import { BrowserWindow } from "electron";
import { IPC, type LinkStatus } from "@vmc/shared";

let current: LinkStatus = { state: "unknown", approvalUrl: null, message: null, target: null, canWake: false };
const listeners = new Set<(status: LinkStatus) => void>();

export function getLinkStatus(): LinkStatus {
  return current;
}

export function onLinkChange(listener: (status: LinkStatus) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLinkStatus(next: LinkStatus): void {
  if (next.state === current.state && next.approvalUrl === current.approvalUrl && next.message === current.message &&
    next.profileId === current.profileId && next.canWake === current.canWake &&
    next.sleep?.state === current.sleep?.state && next.sleep?.at === current.sleep?.at && next.target?.host === current.target?.host && next.target?.user === current.target?.user &&
    (next.target === null) === (current.target === null)) return;
  current = next;
  for (const listener of listeners) listener(next);
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(IPC.linkChanged, next);
}

export function linkTooltip(status: LinkStatus): string {
  if (status.state === "approval") return "Elsewhere · Tailscale SSH needs your approval";
  if (status.state === "offline" && status.sleep) return `Elsewhere · the PC is ${status.sleep.state === "probably" ? "probably asleep" : "asleep"}`;
  if (status.state === "offline") return "Elsewhere · can't reach the host";
  if (status.state === "ok") return "Elsewhere · SSH connected";
  return "Elsewhere";
}
