import { z } from "zod";
import { VmTargetSchema } from "./worktree";

export const NpmMaintenanceInputSchema = z.object({
  target: VmTargetSchema,
  profileId: z.string().min(1).max(200),
});
export type NpmMaintenanceInput = z.infer<typeof NpmMaintenanceInputSchema>;

const bytes = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const NpmMaintenanceBlockedReasonSchema = z.enum(["activity", "inspection", "unsupported", "unsafe", "changed", "limit", "empty", "busy"]);
export type NpmMaintenanceBlockedReason = z.infer<typeof NpmMaintenanceBlockedReasonSchema>;

export const NpmMaintenanceProbeSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), bytes, fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ status: z.literal("blocked"), reason: NpmMaintenanceBlockedReasonSchema }),
  z.object({ status: z.literal("verified"), remainingBytes: bytes }),
  z.object({ status: z.literal("completed-unmeasured") }),
  z.object({ status: z.literal("unverified") }),
]);
export type NpmMaintenanceProbe = z.infer<typeof NpmMaintenanceProbeSchema>;
export type NpmMaintenanceResult =
  | { status: "blocked"; reason: NpmMaintenanceBlockedReason | "disabled" | "expired" }
  | { status: "verified"; beforeBytes: number; remainingBytes: number }
  | { status: "cancelled" | "unavailable" | "completed-unmeasured" | "unverified" };
