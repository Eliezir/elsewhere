import { z } from "zod";
import { VmTargetSchema } from "./worktree";

/** Space review: package caches, rebuildable project files and old projects, on this Mac or a computer over SSH. */

const Bytes = z.number().int().nonnegative();

export const SpaceCacheSchema = z.object({
  id: z.string(),
  label: z.string(),
  path: z.string(),
  bytes: Bytes,
  /** False for stores that projects share files with: clearing them on a schedule would waste space. */
  routine: z.boolean(),
  blocked: z.string().nullable(),
});
export type SpaceCache = z.infer<typeof SpaceCacheSchema>;

export const SpaceProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  bytes: Bytes.nullable(),
  parts: z.array(z.object({ path: z.string(), kind: z.enum(["deps", "build"]), bytes: Bytes })),
  branch: z.string().nullable(),
  /** A git worktree: its branch stays in the main checkout when it is removed. */
  linked: z.boolean(),
  changed: z.number().nullable(),
  unpushed: z.number().nullable(),
  lastUsedAt: z.number().nullable(),
  inUse: z.string().nullable(),
  /** Why the whole project can't be removed. Empty when it can. */
  blockers: z.array(z.string()),
  /** Files git ignores that no tool brings back, such as .env. */
  extras: z.array(z.string()),
  extraCount: z.number(),
  state: z.string(),
});
export type SpaceProject = z.infer<typeof SpaceProjectSchema>;

export const SpaceScanSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    at: z.number(),
    complete: z.boolean(),
    disk: z.object({ freeBytes: Bytes, totalBytes: Bytes }),
    caches: z.array(SpaceCacheSchema),
    projects: z.array(SpaceProjectSchema),
    others: z.array(z.object({ path: z.string(), bytes: Bytes, lastUsedAt: z.number().nullable() })),
  }),
  z.object({ status: z.literal("unavailable"), reason: z.string() }),
]);
export type SpaceScan = z.infer<typeof SpaceScanSchema>;
export type SpaceReady = Extract<SpaceScan, { status: "ready" }>;

/** null is the computer Elsewhere runs on. */
export const SpaceTargetSchema = VmTargetSchema.nullable();
export type SpaceTarget = z.infer<typeof SpaceTargetSchema>;

export const SpaceItemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cache"), id: z.string().max(40) }),
  z.object({ kind: z.literal("parts"), id: z.string().max(8192), parts: z.array(z.string().max(4096)).min(1).max(1000), minIdleDays: z.number().int().positive().optional() }),
  z.object({ kind: z.literal("project"), id: z.string().max(8192), name: z.string().max(512), state: z.string().max(64) }),
]);
export type SpaceItem = z.infer<typeof SpaceItemSchema>;

export const SpaceCleanInputSchema = z
  .object({ target: SpaceTargetSchema, items: z.array(SpaceItemSchema).min(1).max(500) })
  // A project goes alone, after typing its name.
  .refine((input) => input.items.length === 1 || input.items.every((item) => item.kind !== "project"));
export type SpaceCleanInput = z.infer<typeof SpaceCleanInputSchema>;

export const SpaceCleanResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("done"),
    results: z.array(z.object({ kind: z.string(), id: z.string(), state: z.enum(["cleaned", "skipped", "failed"]), reason: z.string().nullable(), freedBytes: Bytes })),
    freeBytes: Bytes,
  }),
  z.object({ status: z.literal("unavailable"), reason: z.string() }),
]);
export type SpaceCleanResult = z.infer<typeof SpaceCleanResultSchema>;

/** What Claude says about an item, by key: "cache:npm", "project:<id>" or "other:<path>". */
export interface SpaceNote {
  advice: "clear" | "remove" | "keep" | "check";
  text: string;
}
export type SpaceReview =
  | { status: "ready"; summary: string; notes: Record<string, SpaceNote> }
  | { status: "unavailable"; reason: string };

export const ROUTINE_KINDS = ["caches", "parts", "projects"] as const;
export type RoutineKind = (typeof ROUTINE_KINDS)[number];
export const RoutineSchema = z.object({
  every: z.enum(["off", "week", "month"]),
  /** Only projects without work for this many days. */
  idleDays: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  /** When it was turned on or last ran. The next run counts from here. */
  since: z.number(),
  last: z.object({ at: z.number(), text: z.string() }).nullable(),
});
export type Routine = z.infer<typeof RoutineSchema>;
export type Routines = Record<RoutineKind, Routine>;
export const RoutineInputSchema = z.object({
  target: SpaceTargetSchema,
  kind: z.enum(ROUTINE_KINDS),
  every: RoutineSchema.shape.every,
  idleDays: RoutineSchema.shape.idleDays,
});
export type RoutineInput = z.infer<typeof RoutineInputSchema>;

const PERIOD_MS = { week: 7 * 86_400_000, month: 30 * 86_400_000 } as const;
export function routineDueAt(routine: Routine): number | null {
  return routine.every === "off" ? null : routine.since + PERIOD_MS[routine.every];
}
