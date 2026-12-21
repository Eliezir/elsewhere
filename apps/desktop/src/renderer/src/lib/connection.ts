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
  if (link.state === "offline" && link.sleep) return "asleep";
  return link.state;
}

export const connectionLabels = {
  empty: "No host configured", checking: "Checking SSH…", approval: "SSH approval required",
  offline: "No response", asleep: "Asleep", ok: "SSH connected",
} as const;

/** The label for the current state, with what the PC said about sleeping: "Asleep since 6:40 PM". */
export function connectionLabel(state: ReturnType<typeof connectionState>, link: LinkStatus): string {
  const sleep = link.sleep;
  if (state === "asleep" && sleep) {
    if (sleep.state === "probably") return "Probably asleep";
    return sleep.at === null ? "Asleep" : "Asleep since " + clockTime(sleep.at);
  }
  if (state === "ok" && sleep?.state === "soon") return "Going to sleep…";
  return connectionLabels[state];
}

export function clockTime(at: number): string {
  const day = new Date(at).toDateString() === new Date().toDateString() ? {} : { month: "short", day: "numeric" } as const;
  return new Date(at).toLocaleString(undefined, { ...day, hour: "numeric", minute: "2-digit" });
}

export function lastReading(at: number) {
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
