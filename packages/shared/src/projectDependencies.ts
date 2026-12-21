import { z } from "zod";
import { VmTargetSchema } from "./worktree";

export const MAX_DEPENDENCY_PROJECTS = 6;
const ProjectPath = z.string().min(1).max(384).refine((path) => !/[\p{C}]/u.test(path));
const Lockfile = z.enum(["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"]);
const SkipReason = z.enum(["outside-home", "missing-project", "not-package", "unsafe", "limit", "changed"]);
export const ProjectDependencyScanInputSchema = z.object({
  profileId: z.string().min(1).max(200),
  target: VmTargetSchema,
  roots: z.array(ProjectPath).min(1).max(MAX_DEPENDENCY_PROJECTS).refine((roots) => new Set(roots).size === roots.length),
});
export type ProjectDependencyScanInput = z.infer<typeof ProjectDependencyScanInputSchema>;

const ProjectDependencyRow = z.discriminatedUnion("state", [
  z.object({ path: ProjectPath, state: z.literal("missing") }),
  z.object({ path: ProjectPath, state: z.literal("skipped"), reason: SkipReason }),
  z.object({
    path: ProjectPath,
    state: z.literal("measured"),
    bytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    modifiedAtMs: z.number().int().min(-8.64e15).max(8.64e15),
    lockfiles: z.array(Lockfile).max(6).refine((lockfiles) => new Set(lockfiles).size === lockfiles.length),
  }),
]);
export const ProjectDependencyRowsSchema = z.array(ProjectDependencyRow).max(MAX_DEPENDENCY_PROJECTS);
export type ProjectDependencyScanResult =
  | { status: "ready"; rows: z.infer<typeof ProjectDependencyRowsSchema> }
  | { status: "unavailable"; message: string };
