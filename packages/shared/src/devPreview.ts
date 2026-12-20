import { z } from "zod";
import { VmTargetSchema } from "./worktree";

export const DevPreviewCandidateSchema = z.object({
  port: z.number().int().min(1).max(65535),
  pid: z.number().int().positive(),
  cwd: z.string().startsWith("/").max(4000),
});
export type DevPreviewCandidate = z.infer<typeof DevPreviewCandidateSchema>;

export const DevPreviewRequestSchema = z.object({ target: VmTargetSchema, candidate: DevPreviewCandidateSchema });
export type DevPreviewRequest = z.infer<typeof DevPreviewRequestSchema>;

export type DevPreviewList =
  | { status: "ready"; target: z.infer<typeof VmTargetSchema>; candidates: DevPreviewCandidate[] }
  | { status: "unavailable"; message: string };
export type DevPreviewOpen = { status: "opened" } | { status: "unavailable"; message: string };
