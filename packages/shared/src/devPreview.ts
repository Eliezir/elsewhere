import { z } from "zod";
import { VmTargetSchema } from "./worktree";

const DisplayRefSchema = z.string().min(1).max(512).refine((ref) => !/[\p{C}]/u.test(ref));
const DevPreviewGitRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("branch"), name: DisplayRefSchema }),
  z.object({ kind: z.literal("detached"), commit: z.string().regex(/^[0-9a-f]{8,64}$/) }),
  z.object({ kind: z.literal("unknown") }),
]);

export const DevPreviewCandidateSchema = z.object({
  port: z.number().int().min(1).max(65535),
  pid: z.number().int().positive(),
  cwd: z.string().startsWith("/").max(4000),
  gitRef: DevPreviewGitRefSchema,
});
export type DevPreviewCandidate = z.infer<typeof DevPreviewCandidateSchema>;

export const DevPreviewRequestSchema = z.object({ target: VmTargetSchema, candidate: DevPreviewCandidateSchema });
export type DevPreviewRequest = z.infer<typeof DevPreviewRequestSchema>;

export type DevPreviewList =
  | { status: "ready"; target: z.infer<typeof VmTargetSchema>; candidates: DevPreviewCandidate[] }
  | { status: "unavailable"; message: string };
export type DevPreviewOpen = { status: "opened" } | { status: "unavailable"; message: string };
