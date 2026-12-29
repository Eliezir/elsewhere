import { z } from "zod";
import { PublishedSleepSchema } from "./hostSleep";
import { GamingResultSchema, PowerActionSchema } from "./pcMode";
import { IdleActionSchema } from "./shutdown";

/** What the phone app and the small server in WSL say to each other. Reached over Tailscale only. */
export const PHONE_PORT = 47_615;

/** An agent that wrote something this recently counts as working. */
export const WORKING_SECONDS = 120;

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
  /** Coding agents that wrote something in the last hour. Never what they wrote. */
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
    icon: z.string().regex(/^[a-f0-9]{16}$/).nullable().optional(),
  })),
  /** The first look for projects is still going. */
  scanning: z.boolean(),
  /** Null when the scan failed or hasn't finished, which is not the same as nothing running. */
  projects: z.array(z.object({ name: z.string(), ref: z.string().nullable(), port: z.number() })).nullable(),
  /** What the Windows app decided about sleeping. */
  sleep: PublishedSleepSchema.nullable(),
  /** The idle watcher in WSL. */
  idle: z.object({ state: z.enum(["off", "watching", "counting-down"]), action: IdleActionSchema.nullable(), idleMinutes: z.number().nullable(), secondsLeft: z.number().nullable() }),
  /** Whether the phone that asked is on the PC's own network. Null when that can't be told, or from an older server. */
  phone: z.enum(["home", "away"]).nullable().default(null),
});
export type PhoneStatus = z.infer<typeof PhoneStatusSchema>;

export const PhonePowerSchema = z.object({ action: PowerActionSchema, force: z.boolean().default(false) });
export type PhonePower = z.input<typeof PhonePowerSchema>;
export const PhonePowerResultSchema = GamingResultSchema;
export type PhonePowerResult = z.infer<typeof PhonePowerResultSchema>;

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

export function pairLink({ host, port, token }: PhonePair): string {
  return `elsewhere://pair?host=${host}&port=${port}&token=${token}`;
}

export function parsePairLink(link: string): PhonePair | null {
  const query = /^elsewhere:\/\/\/?pair\?([\w=&.-]+)$/.exec(link.trim())?.[1];
  if (!query) return null;
  const fields = new Map(query.split("&").map((part) => part.split("=", 2) as [string, string]));
  const host = fields.get("host") ?? "";
  const port = Number(fields.get("port"));
  const token = fields.get("token") ?? "";
  return isTailscaleHost(host) && Number.isInteger(port) && port > 0 && port < 65_536 && /^[\w-]{43}$/.test(token) ? { host, port, token } : null;
}
