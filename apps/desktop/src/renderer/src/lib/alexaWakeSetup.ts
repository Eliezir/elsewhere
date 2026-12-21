import type { LinkStatus } from "@vmc/shared";

type SelectedProfile = { id: string; host: string; user: string };

export type AlexaSshReadiness = "needs-target" | "unchecked" | "responded" | "approval" | "no-response";

/** An SSH setup hint, never proof of a configured Alexa routine or a wake event. */
export function alexaSshReadiness(
  profile: SelectedProfile,
  targetConfigured: boolean,
  lastLink: LinkStatus,
): AlexaSshReadiness {
  if (!targetConfigured) return "needs-target";
  if (lastLink.profileId !== profile.id ||
    lastLink.target?.host !== profile.host.trim() ||
    lastLink.target?.user !== profile.user.trim()) return "unchecked";
  switch (lastLink.state) {
    case "ok": return "responded";
    case "approval": return "approval";
    case "offline": return "no-response";
    default: return "unchecked";
  }
}
