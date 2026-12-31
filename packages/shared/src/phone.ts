import { z } from "zod";
import { PublishedSleepSchema } from "./hostSleep";
import { GamingResultSchema, PowerActionSchema } from "./pcMode";
import { RGB_ACTIONS } from "./rgb";
import { IdleActionSchema, WaitsForSchema } from "./shutdown";

export { POWER_START_SECONDS, POWER_WARNING_SECONDS } from "./pcMode";
export { FINISH_MINUTES } from "./shutdown";

/** What the phone app and the small server in WSL say to each other. Reached over Tailscale only. */
export const PHONE_PORT = 47_615;

/** An agent that wrote something this recently counts as working. */
export const WORKING_SECONDS = 120;

/** Only T3's own address, because the phone opens it. */
const ChatLinkSchema = z.string().regex(/^https:\/\/app\.t3\.codes\/threads\/[\w%-]+\/[\w%-]+$/);
/** A chat in T3 Code. Only its title. The one thing the phone gets from inside a chat is an open question, in `PhoneAskSchema`. */
export const PhoneChatSchema = z.object({
  link: ChatLinkSchema,
  title: z.string(),
  /** `waiting`: it asked something and needs an answer. */
  state: z.enum(["working", "waiting", "quiet"]),
});
export type PhoneChat = z.infer<typeof PhoneChatSchema>;

const IconNameSchema = z.string().regex(/^[a-f0-9]{16}$/);
/** A T3 Code chat that can't go on without an answer. */
export const PhoneAskSchema = z.object({
  link: ChatLinkSchema,
  title: z.string(),
  question: z.string(),
  /** Questions asked at the same time, after this one. */
  more: z.number().int(),
  /** The repository, or else the folder. */
  project: z.string(),
  icon: IconNameSchema.nullable(),
  at: z.number(),
});
export type PhoneAsk = z.infer<typeof PhoneAskSchema>;
export const PhoneStatusSchema = z.object({
  version: z.literal(1),
  name: z.string().max(100),
  health: z.object({
    cpu: z.number(),
    memUsedGb: z.number(),
    memTotalGb: z.number(),
    diskUsedGb: z.number(),
    diskTotalGb: z.number(),
    uptimeSeconds: z.number(),
  }).nullable(),
  /** Coding agents that wrote something in the last hour. Never what they wrote, apart from the titles T3 Code gave their chats and `asks`. */
  agents: z.array(z.object({
    tool: z.enum(["claude", "codex"]),
    /** The folder's name. */
    project: z.string(),
    idleSeconds: z.number(),
    /** Sessions in this folder that wrote something in the last two minutes. Missing from an older server. */
    working: z.number().int().optional(),
    /** The repository the folder belongs to, also for a worktree. */
    repo: z.string().nullable().optional(),
    /** Ask for the picture at /v1/icon/<icon>. */
    icon: IconNameSchema.nullable().optional(),
    /** The same folder and tool keep the same one. */
    id: z.string().optional(),
    /** T3 Code chats in this folder, newest first. A phone that can't read them still shows the agent. */
    chats: z.array(PhoneChatSchema).optional().catch(undefined),
  })),
  /** What waits for an answer, newest first. Empty from an older server. A phone that can't read them still shows the rest. */
  asks: z.array(PhoneAskSchema).default([]).catch([]),
  /** The first look for projects is still going. */
  scanning: z.boolean(),
  /** Null when the scan failed or hasn't finished, which is not the same as nothing running. */
  projects: z.array(z.object({ name: z.string(), ref: z.string().nullable(), port: z.number(), repo: z.string().nullable().optional(), icon: IconNameSchema.nullable().optional() })).nullable(),
  /** What the Windows app decided about sleeping. */
  sleep: PublishedSleepSchema.nullable(),
  /** The idle watcher in WSL. */
  idle: z.object({ state: z.enum(["off", "watching", "counting-down"]), action: IdleActionSchema.nullable(), idleMinutes: z.number().nullable(), secondsLeft: z.number().nullable(),
    /** One time, when everything finishes. This and the next two are missing from an older server. */
    once: z.boolean().optional(),
    waitsFor: WaitsForSchema.nullable().optional(),
    idleForMinutes: z.number().nullable().optional() }),
  /** Whether the phone that asked is on the PC's own network. Null when that can't be told, or from an older server. */
  phone: z.enum(["home", "away"]).nullable().default(null),
  /** What else this server can do. Empty from an older one. */
  can: z.array(z.string()).default([]),
});
export type PhoneStatus = z.infer<typeof PhoneStatusSchema>;

export const PhonePowerSchema = z.object({ action: PowerActionSchema, force: z.boolean().default(false) });
export type PhonePower = z.input<typeof PhonePowerSchema>;
export const PhonePowerResultSchema = GamingResultSchema;
export type PhonePowerResult = z.infer<typeof PhonePowerResultSchema>;

/** Whether a shutdown or restart was still on its way, and got stopped. */
export const PhoneCancelSchema = z.object({ cancelled: z.boolean() });

/** What the PC does by itself once WSL has been idle for a while. Turning it off is `stay-on`. */
export const PhoneIdleSchema = z.object({ action: IdleActionSchema, idleMinutes: z.number().int().min(5).max(240), once: z.boolean().optional() });
export type PhoneIdle = z.infer<typeof PhoneIdleSchema>;

export const PhoneLightsInputSchema = z.object({ action: z.enum(RGB_ACTIONS) });
export const PhoneLightsSchema = z.object({
  /**
   * `ready`: can be switched. `closed`: Elsewhere isn't open on Windows. `not-set-up`: no OpenRGB profiles chosen there.
   * `held`: Windows isn't in Work mode. `failed`: OpenRGB didn't answer. `none`: Elsewhere on Windows is too old.
   */
  state: z.enum(["ready", "closed", "not-set-up", "held", "failed", "none"]),
  /** The last request OpenRGB took since Elsewhere opened. It can't say what the lights really look like. */
  last: z.enum(RGB_ACTIONS).nullable(),
});
export type PhoneLights = z.infer<typeof PhoneLightsSchema>;

/** Cleanup in WSL. The phone only gets names and sizes, and only offers what a tool downloads or builds again. Never whole projects. */
export const PhoneSpaceItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["cache", "project"]),
  name: z.string(),
  bytes: z.number(),
  lastUsedAt: z.number().nullable(),
  /** Why it can't be cleared now. */
  blocked: z.string().nullable(),
  /** Costs little to clear: a plain download cache, or a project nobody touched for a month. */
  suggested: z.boolean(),
});
export type PhoneSpaceItem = z.infer<typeof PhoneSpaceItemSchema>;
export const PhoneSpaceSchema = z.object({
  state: z.enum(["idle", "scanning", "cleaning"]),
  /** When the current scan or cleanup started. */
  since: z.number().nullable(),
  /** Why the last scan or cleanup didn't finish. */
  problem: z.string().nullable(),
  scan: z.object({ at: z.number(), complete: z.boolean(), freeBytes: z.number(), totalBytes: z.number(), items: z.array(PhoneSpaceItemSchema) }).nullable(),
  result: z.object({ at: z.number(), freedBytes: z.number(), cleaned: z.number(), skipped: z.array(z.object({ name: z.string(), reason: z.string() })) }).nullable(),
});
export type PhoneSpace = z.infer<typeof PhoneSpaceSchema>;
/** `at` is the scan the person was looking at. */
export const PhoneSpaceCleanSchema = z.object({ at: z.number(), ids: z.array(z.string().max(8200)).min(1).max(500) });
export type PhoneSpaceClean = z.infer<typeof PhoneSpaceCleanSchema>;

export interface PhonePair { host: string; port: number; token: string }

/**
 * Tailscale addresses only (100.64.0.0/10 and *.ts.net), so a code can't point the phone at a public server.
 * Mobile carriers use that range too: with Tailscale off, a request can reach the carrier's network instead.
 */
export function isTailscaleHost(host: string): boolean {
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/i.test(host)) return true;
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number);
  return parts !== undefined && parts.every((n) => n <= 255) && parts[0] === 100 && (parts[1] ?? 0) >= 64 && (parts[1] ?? 0) <= 127;
}

/** What a code or a link carries: where to ask, and the secret that lets this device in. */
export function makeLink(kind: string, { host, port, token }: PhonePair): string {
  return `elsewhere://${kind}?host=${host}&port=${port}&token=${token}`;
}

export function parseLink(kind: string, link: string): PhonePair | null {
  const query = /^elsewhere:\/\/\/?([a-z]+)\?([\w=&.-]+)$/.exec(link.trim());
  if (query?.[1] !== kind) return null;
  const fields = new Map((query[2] ?? "").split("&").map((part) => part.split("=", 2) as [string, string]));
  const host = fields.get("host") ?? "";
  const port = Number(fields.get("port"));
  const token = fields.get("token") ?? "";
  return isTailscaleHost(host) && Number.isInteger(port) && port > 0 && port < 65_536 && /^[\w-]{43}$/.test(token) ? { host, port, token } : null;
}

export const pairLink = (pair: PhonePair): string => makeLink("pair", pair);
export const parsePairLink = (link: string): PhonePair | null => parseLink("pair", link);
