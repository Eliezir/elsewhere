import { it, expect } from "vitest";
import { projectIdentity, previewFor } from "./preview";

const entry = { pid: 50, port: 5173, cwd: "/tmp/Studio alpha" };

it("uses the current checkout ref and never infers one from the folder", () => {
  expect(projectIdentity({ ...entry, gitRef: { kind: "branch", name: "feature/xyz" } })).toMatchObject({ initials: "SA", name: "Studio alpha", ref: "feature/xyz" });
  expect(projectIdentity({ ...entry, gitRef: { kind: "detached", commit: "a13de41" } }).ref).toBe("Detached · a13de41");
  expect(projectIdentity({ ...entry, gitRef: { kind: "unknown" } }).ref).toBe("Branch unavailable");
});

it("discards a scan for another address or SSH account", () => {
  const target = { host: "pc", user: "dev" };
  const result = { status: "ready" as const, target, candidates: [] };
  expect(previewFor(result, target)).toBe(result);
  expect(previewFor(result, { ...target, user: "other" })).toBeNull();
  expect(previewFor(result, { ...target, host: "other" })).toBeNull();
});
