import { z } from "zod";

/** `log` runs every check and records when it would have slept, without sleeping. */
export const AutoSleepModeSchema = z.enum(["off", "log", "sleep"]);
export type AutoSleepMode = z.infer<typeof AutoSleepModeSchema>;

/** Why the PC stays awake right now. */
export const AutoSleepHoldSchema = z.enum(["not-work", "in-use", "screen", "windows-busy", "agent", "build", "wsl-busy", "unknown"]);
export type AutoSleepHold = z.infer<typeof AutoSleepHoldSchema>;

export const AutoSleepEventSchema = z.object({
  kind: z.enum(["would-sleep", "slept", "cancelled", "failed"]),
  at: z.number(),
  /** When the PC came back, for `slept`. */
  until: z.number().optional(),
});
export type AutoSleepEvent = z.infer<typeof AutoSleepEventSchema>;

export const AutoSleepSettingsSchema = z.object({
  mode: AutoSleepModeSchema,
  idleMinutes: z.number().int().min(5).max(120),
});
export type AutoSleepSettings = z.infer<typeof AutoSleepSettingsSchema>;

export const AutoSleepPhaseSchema = z.enum(["off", "held", "waiting", "countdown"]);

/** What the Windows app writes into WSL for the Mac. Durations, not clock times: the two clocks can differ. */
export const PublishedSleepSchema = AutoSleepSettingsSchema.extend({
  version: z.literal(1),
  phase: AutoSleepPhaseSchema,
  hold: AutoSleepHoldSchema.nullable(),
  /** Time left before sleep if nothing happens; the real countdown in the `countdown` phase. */
  sleepInMs: z.number().min(0).nullable(),
  last: AutoSleepEventSchema.nullable(),
});
export type PublishedSleep = z.infer<typeof PublishedSleepSchema>;

/** Status on the Windows PC itself. */
export type AutoSleepStatus =
  | { supported: false }
  | (Omit<PublishedSleep, "version" | "last"> & { supported: true; events: AutoSleepEvent[] });

/** Attached to the link on the Mac. `probably` means nobody announced it, but everything points to it. */
export const LinkSleepSchema = z.object({
  state: z.enum(["soon", "asleep", "probably"]),
  /** Clock time on this Mac: when it sleeps (`soon`) or fell asleep. Null when only estimated. */
  at: z.number().nullable(),
});
export type LinkSleep = z.infer<typeof LinkSleepSchema>;
