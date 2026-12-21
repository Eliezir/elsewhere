import { describe, expect, it } from "vitest";
import type { DevPreviewList } from "@vmc/shared";
import { projectsPhase, type PhaseInput } from "./phase";

const target = { host: "pc", user: "dev" };
const ready = (n: number): Extract<DevPreviewList, { status: "ready" }> => ({
  status: "ready", target,
  candidates: Array.from({ length: n }, (_, i) => ({ port: 5173 + i, pid: 100 + i, cwd: "/home/dev/p" + i, gitRef: { kind: "branch" as const, name: "main" } })),
});
const base: PhaseInput = { connection: "ok", pc: true, data: undefined, scan: null, fetching: false, failed: false, pending: false };

describe("running-projects phase", () => {
  it("gives each blocked connection its own reason", () => {
    expect(projectsPhase({ ...base, connection: "empty" })).toEqual({ kind: "blocked", reason: "no-host" });
    expect(projectsPhase({ ...base, pc: false })).toEqual({ kind: "blocked", reason: "not-pc" });
    expect(projectsPhase({ ...base, connection: "approval" })).toEqual({ kind: "blocked", reason: "approval" });
    expect(projectsPhase({ ...base, connection: "offline" })).toEqual({ kind: "blocked", reason: "offline" });
    expect(projectsPhase({ ...base, connection: "checking" })).toEqual({ kind: "checking" });
  });

  it("never shows a failed or unavailable scan as nothing running", () => {
    expect(projectsPhase({ ...base, failed: true }).kind).toBe("failed");
    expect(projectsPhase({ ...base, data: { status: "unavailable", message: "WSL is not running." } }))
      .toEqual({ kind: "failed", message: "WSL is not running." });
    expect(projectsPhase({ ...base, data: ready(0) }).kind).toBe("failed");
  });

  it("separates scanning, empty and a list, and keeps the list during a refresh", () => {
    expect(projectsPhase({ ...base, pending: true })).toEqual({ kind: "scanning" });
    expect(projectsPhase({ ...base, fetching: true })).toEqual({ kind: "scanning" });
    expect(projectsPhase({ ...base, data: ready(0), scan: ready(0) })).toEqual({ kind: "empty" });
    expect(projectsPhase({ ...base, data: ready(2), scan: ready(2), fetching: true })).toMatchObject({ kind: "ready", refreshing: true });
  });
});
