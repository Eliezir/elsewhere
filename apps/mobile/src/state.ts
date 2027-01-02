import { isTailscaleHost, POWER_START_SECONDS, POWER_WARNING_SECONDS, type PhoneStatus } from "@vmc/shared/phone";
import type { PcError } from "./api";
import { finishes, isWorking } from "./words";

export type Action = "sleep" | "shutdown" | "restart";

export interface Sent { action: Action; at: number; gone?: boolean }

/** What this phone keeps between checks, because a PC that is asleep or off can't answer. */
export interface Memory {
  name: string | null;
  /** The last time the PC answered. */
  seenAt: number | null;
  upSince: number | null;
  /** Projects where an agent was working at the last answer. */
  working: string[];
  /** How many agents that was, and the projects they are in, for their icons. */
  agents: number;
  projects: { name: string; icon: string | null }[];
  /** When the last agent stopped writing. Null while one is working, or when none ran in the last hour. */
  quietSince: number | null;
  freeGb: number | null;
  place: PhoneStatus["phone"];
  /** The last power action the PC accepted from this phone. `gone` once the PC stopped answering after it. */
  sent: Sent | null;
  /** Whether the PC can stop a shutdown on its way. An older server can't. */
  canCancel: boolean;
  /** At its last answer the PC was set to shut down once everything finishes. Silence after that means it did. */
  finish: boolean;
  /** Whether the lights could be switched the last time this phone looked. */
  lights: boolean;
  /** The PC can wait for everything to finish. An older server can't. */
  canFinish: boolean;
  /** An action the PC accepted but never carried out, for example because someone stopped it there. */
  stayed: { action: Action; at: number } | null;
  /** When this phone last asked for the PC to be woken. */
  wakeAt: number | null;
  /** The last notification button that was handled. Android can deliver the same tap twice. */
  handledTap: string | null;
  /** This phone's Tailscale address, from when the PC last answered. */
  address: string | null;
  /** The notification already said Tailscale is off. Swiped away, it stays away until Tailscale was on again. */
  toldOff: boolean;
  /** The sleep or shutdown the notification already told about, from `goneKey`. Swiped away, it stays away until the PC was on again. */
  toldGone: string | null;
}
export const EMPTY: Memory = { name: null, seenAt: null, upSince: null, working: [], agents: 0, projects: [], quietSince: null, freeGb: null, place: null, sent: null, canCancel: false, finish: false, lights: false, canFinish: false, stayed: null, wakeAt: null, handledTap: null, address: null, toldOff: false, toldGone: null };

/** `mobile` is mobile data, with or without Tailscale on top. */
export interface Net { internet: boolean; tailscale: boolean; mobile: boolean }

/** Some mobile carriers hand out addresses from Tailscale's range, so on mobile data only the phone's own one counts, once it's known. */
export const tailscaleOn = (ip: string, known: string | null, mobile: boolean): boolean => isTailscaleHost(ip) && (!mobile || known === null || ip === known);

export type Reply = { ok: true; status: PhoneStatus } | { ok: false; kind: PcError["kind"]; message: string };
export type State = "on" | "leaving" | "asleep" | "off" | "restarting" | "waking" | "not-woken" | "no-answer" | "tailscale-off" | "no-internet" | "problem";

export const WAKE_MS = 3 * 60_000;
const NOT_WOKEN_MS = 15 * 60_000;
const RESTART_MS = 5 * 60_000;
const MAX_PROJECTS = 12;
const STAYED_MS = 10 * 60_000;
/** Closing Windows takes a while too. Answering for longer than this means it isn't going. */
const CLOSING_MS = 60_000;
/** Checks this close together leave no room for a sleep or a restart that nobody noticed. */
const WATCHED_MS = 30_000;

/** When the PC stops waiting and starts on it: right away for sleep, after Windows' warning for the others. */
export const leavesAt = ({ action, at }: Sent): number => at + (POWER_START_SECONDS + (action === "sleep" ? 0 : POWER_WARNING_SECONDS)) * 1000;
/** Whole seconds until then, and 0 while Windows closes. */
export const secondsLeft = (sent: Sent, now: number): number => Math.max(0, Math.ceil((leavesAt(sent) - now) / 1000));

export function remember(memory: Memory, reply: Reply, now: number): Memory {
  // Before its time is up, silence is only a bad connection.
  if (!reply.ok) return reply.kind === "away" && memory.sent && !memory.sent.gone && now >= leavesAt(memory.sent) ? { ...memory, sent: { ...memory.sent, gone: true } } : memory;
  const { name, health, agents, phone, can, idle } = reply.status;
  // An older server doesn't count, so each folder it lists is one agent.
  const busy = agents.map((a) => ({ ...a, count: a.working ?? (isWorking(a.idleSeconds) ? 1 : 0) })).filter((a) => a.count > 0);
  const projects = new Map(busy.map((a) => [a.repo ?? a.project, a.icon ?? null]));
  const upSince = health ? now - health.uptimeSeconds * 1000 : null;
  const { sent, stayed } = memory;
  const cameBack = sent !== null && (sent.gone === true || (upSince !== null && upSince > sent.at));
  const gaveUp = sent !== null && !cameBack && now >= leavesAt(sent) + CLOSING_MS;
  return {
    ...memory,
    name,
    seenAt: now,
    upSince,
    working: [...new Set(busy.map((a) => a.project))],
    agents: busy.reduce((sum, a) => sum + a.count, 0),
    projects: [...projects].slice(0, MAX_PROJECTS).map(([project, icon]) => ({ name: project, icon })),
    quietSince: busy.length === 0 && agents.length > 0 ? now - Math.min(...agents.map((a) => a.idleSeconds)) * 1000 : null,
    freeGb: health ? health.diskTotalGb - health.diskUsedGb : null,
    place: phone,
    sent: cameBack || gaveUp ? null : sent,
    canCancel: can.includes("cancel"),
    canFinish: can.includes("finish"),
    finish: idle.action === "shutdown" && finishes(idle),
    stayed: gaveUp && memory.seenAt !== null && now - memory.seenAt < WATCHED_MS ? { action: sent.action, at: now } : stayed && now - stayed.at < STAYED_MS ? stayed : null,
    wakeAt: null,
    toldGone: null,
  };
}

export function stateOf(memory: Memory, reply: Reply, net: Net, now: number): State {
  if (memory.sent && !memory.sent.gone && (reply.ok || (reply.kind === "away" && now < leavesAt(memory.sent)))) return "leaving";
  if (reply.ok) return "on";
  if (reply.kind !== "away") return "problem";
  if (!net.internet) return "no-internet";
  if (!net.tailscale) return "tailscale-off";
  if (memory.wakeAt !== null) {
    const since = now - memory.wakeAt;
    if (since < WAKE_MS) return "waking";
    if (since < NOT_WOKEN_MS) return "not-woken";
  }
  if (memory.sent?.action === "sleep") return "asleep";
  if (memory.sent?.action === "shutdown") return "off";
  if (memory.sent && now - memory.sent.at < RESTART_MS) return "restarting";
  if (memory.finish && !memory.sent) return "off";
  return "no-answer";
}

/**
 * What the notification talks about. Alexa wakes the PC without Tailscale, so after a sleep or shutdown from here the way back comes first.
 * A home helper is only reached over Tailscale, so with nothing else (`needsTailscale`) turning that on comes first.
 */
export function noticeOf(state: State, { sent, wakeAt }: Pick<Memory, "sent" | "wakeAt">, needsTailscale = false): State {
  if (needsTailscale || state !== "tailscale-off" || !sent?.gone || wakeAt !== null || sent.action === "restart") return state;
  return sent.action === "sleep" ? "asleep" : "off";
}

/** Tells one time the PC was away from another, and a wake that failed from the sleep before it. Null while there is nothing to remember. */
export const goneKey = (state: State, { sent, wakeAt }: Pick<Memory, "sent" | "wakeAt">): string | null =>
  state === "off" || state === "asleep" || state === "not-woken" ? `${sent?.at ?? 0}:${wakeAt ?? 0}` : null;

export type Notify = "away" | "always" | "never";

/** What the fixed notification should do. The phone's place is only known while the PC answers, so an unknown place counts as away. */
export function showsNotification(state: State, memory: Memory, notify: Notify, mobile = false): boolean {
  if (notify === "never") return false;
  // The place is from before Tailscale went off. Mobile data means the phone left home since.
  if (state === "tailscale-off") return notify === "always" || memory.place !== "home" || mobile;
  if (state === "on") return notify === "always" || memory.place !== "home";
  // Sent from this phone, so the way back belongs in the same place.
  return state === "leaving" || state === "restarting" || state === "off" || state === "asleep" || state === "waking" || state === "not-woken";
}

/** The parts of the first screen that can be hidden, from top to bottom. Power isn't one of them. */
export const PARTS = ["lights", "finish", "stats", "space", "idle", "agents", "projects"] as const;
export type Part = (typeof PARTS)[number];

export function hiddenFrom(text: string): Part[] {
  const saved: unknown = JSON.parse(text);
  return Array.isArray(saved) ? PARTS.filter((part) => saved.includes(part)) : [];
}

/** Something already set to turn the PC off shows even when its part is hidden, or nobody could see it or stop it. */
export function shows(part: Part, hidden: readonly Part[], idle?: PhoneStatus["idle"]): boolean {
  if (!hidden.includes(part)) return true;
  if (!idle || idle.state === "off") return false;
  return idle.once === true ? part === "finish" : part === "idle";
}
