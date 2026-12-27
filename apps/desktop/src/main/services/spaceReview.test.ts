import type { SpaceProject, SpaceReady } from "@vmc/shared";
import { describe, expect, it } from "vitest";
import { interpretReview, reviewRows, reviewScript } from "./spaceReview";

const GB = 1024 ** 3;
const NOW = 1_800_000_000_000;
const project = (name: string, over: Partial<SpaceProject> = {}): SpaceProject => ({
  id: name, name, path: `~/${name}`, bytes: 2 * GB, parts: [{ path: "node_modules", kind: "deps", bytes: GB }], branch: "main", linked: false,
  changed: 0, unpushed: 0, lastUsedAt: NOW - 100 * 86_400_000, inUse: null, blockers: [], extras: [".env.secret-name"], extraCount: 1, state: "s", ...over,
});
const scan: SpaceReady = {
  status: "ready", at: NOW, complete: true, disk: { freeBytes: 1, totalBytes: 2 },
  caches: [{ id: "npm", label: "npm downloads", path: "~/.npm/_cacache", bytes: 3 * GB, routine: true, blocked: null }],
  projects: [project("a|b\n9|x"), project("dirty", { bytes: GB, blockers: ["2 uncommitted changes"] })],
  others: [{ path: "~/backup", bytes: 5 * GB, lastUsedAt: null }],
};
const answer = (items: unknown[]) => JSON.stringify({ is_error: false, structured_output: { summary: "Start with npm.", items } });

describe("Claude's review", () => {
  it("sends one line per item, without ignored file names", () => {
    const { text, keys } = reviewRows(scan, NOW);
    expect(text.split("\n")).toHaveLength(4);
    expect(keys).toEqual(["other:~/backup", "cache:npm", "project:a|b\n9|x", "project:dirty"]);
    expect(text).not.toContain("secret-name");
    expect(text).toContain("last used 100 days ago");
  });

  it("gives Claude no tools and no project settings", () => {
    const script = reviewScript("1|cache|$(touch x)'|1 GB|");
    expect(script).toContain('--tools ""');
    expect(script).toContain("--restricted");
    expect(script).not.toContain("touch x");
  });

  it("never lets the advice go past Elsewhere's own checks", () => {
    const { keys, removable } = reviewRows(scan, NOW);
    const result = interpretReview(answer([
      { id: 1, advice: "remove", note: "Old backup" }, { id: 2, advice: "clear", note: "Safe" }, { id: 3, advice: "remove", note: "Finished" },
      { id: 4, advice: "remove", note: "Dirty" }, { id: 99, advice: "remove", note: "Unknown" },
    ]), keys, removable);
    expect(result.status === "ready" && Object.values(result.notes).map((n) => n.advice)).toEqual(["check", "clear", "remove", "clear"]);
  });

  it.each([
    ["@@NOCLAUDE\n", /isn't installed/],
    [JSON.stringify({ is_error: true, result: "Please run /login" }), /Sign in/],
    [JSON.stringify({ is_error: true, result: "You've hit your usage limit" }), /limit/],
    ["not json", /didn't finish/],
    [JSON.stringify({ structured_output: { items: "x" } }), /didn't finish/],
  ])("explains a failure: %s", (stdout, reason) => {
    const result = interpretReview(stdout, [], new Set());
    expect(result.status === "unavailable" && result.reason).toMatch(reason);
  });
});
