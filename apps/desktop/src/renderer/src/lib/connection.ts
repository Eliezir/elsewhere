import { VmTargetSchema, type LinkStatus } from "@vmc/shared";
import type { HostProfile } from "./settings";

export const pendingLink: LinkStatus = { state: "unknown", approvalUrl: null, message: null };

export function profileKey(p: HostProfile) {
  return JSON.stringify([p.id, p.host.trim(), p.user.trim(), p.kind]);
}

export function selectedLink(p: HostProfile, link: LinkStatus): LinkStatus {
  if (!link.target || (link.profileId !== undefined && link.profileId !== p.id) ||
    link.target.host !== p.host.trim() || link.target.user !== p.user.trim()) return pendingLink;
  return link;
}

export function connectionState(p: HostProfile, raw: LinkStatus) {
  if (!VmTargetSchema.safeParse({ host: p.host.trim(), user: p.user.trim() }).success) return "empty";
  const link = selectedLink(p, raw);
  if (link.state === "unknown") return "checking";
  return link.state;
}

export const connectionLabels = {
  empty: "No host configured", checking: "Checking SSH…", approval: "SSH approval required",
  offline: "No response", ok: "SSH connected",
} as const;

export function lastReading(at: number) {
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
