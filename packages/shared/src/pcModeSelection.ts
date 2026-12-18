import { z } from "zod";

export const PcOperatingModeSchema = z.enum(["unknown", "work", "game"]);
export type PcOperatingMode = z.infer<typeof PcOperatingModeSchema>;

export const PcModeSelectionRecordSchema = z.strictObject({
  version: z.literal(1),
  mode: PcOperatingModeSchema,
  source: z.literal("local-user-selection"),
  selectedAtMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});
export type PcModeSelectionRecord = z.infer<typeof PcModeSelectionRecordSchema>;

export type PcModeSelection =
  | { status: "ready"; record: PcModeSelectionRecord | null }
  | { status: "unsupported" }
  | { status: "unavailable"; reason: "read" | "write" | "invalid-selection" };
