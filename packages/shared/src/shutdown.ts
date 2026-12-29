import { z } from "zod";
import { VmTargetSchema } from "./worktree";

export const IdleActionSchema = z.enum(["shutdown", "sleep"]);
export type IdleAction = z.infer<typeof IdleActionSchema>;

/** "When everything finishes" waits this long with nothing going on, so a short break between two steps isn't taken for the end. */
export const FINISH_MINUTES = 10;

/** What keeps the PC on: an agent or a T3 Code chat, a build or test, or WSL being busy with something else. */
export const WaitsForSchema = z.enum(["agent", "build", "load"]);

export const ShutdownTargetSchema = z.object({ target: VmTargetSchema });
export type ShutdownTarget = z.infer<typeof ShutdownTargetSchema>;

export const ShutdownArmSchema = z.object({
  target: VmTargetSchema,
  idleMinutes: z.number().int().min(1).max(240),
  graceSeconds: z.number().int().min(30).max(600),
  action: IdleActionSchema.default("shutdown"),
  /** Does it one time, then stops watching. */
  once: z.boolean().optional(),
});
export type ShutdownArm = z.infer<typeof ShutdownArmSchema>;

export const ShutdownStatusSchema = z.object({
  reachable: z.boolean(),
  error: z.string().nullable(),
  state: z.enum(["off", "watching", "counting-down"]),
  action: IdleActionSchema.nullable(),
  idleMinutes: z.number().nullable(),
  graceSeconds: z.number().nullable(),
  idleForMinutes: z.number().nullable(),
  secondsLeft: z.number().nullable(),
  once: z.boolean(),
  waitsFor: WaitsForSchema.nullable(),
});
export type ShutdownStatus = z.infer<typeof ShutdownStatusSchema>;
