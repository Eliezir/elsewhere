import { describe, expect, it } from "vitest";
import { cleanupCheckKey, countsAsWeeklyCheck, weeklyCleanupStatus } from "./weeklyCleanup";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const NOW = 2_000_000_000_000;

describe("weekly cleanup check", () => {
  it("isolates the SSH target and normalizes host whitespace/case", () => {
    expect(cleanupCheckKey(" PC ", "alice")).toBe(cleanupCheckKey("pc", "alice"));
    expect(cleanupCheckKey("pc", "alice")).not.toBe(cleanupCheckKey("pc", "bob"));
    expect(cleanupCheckKey("pc", "alice")).not.toBe(cleanupCheckKey("vm", "alice"));
  });

  it("is due once seven days have elapsed", () => {
    expect(weeklyCleanupStatus(String(NOW - WEEK + 1), NOW).due).toBe(false);
    expect(weeklyCleanupStatus(String(NOW - WEEK), NOW)).toEqual({ lastCheck: NOW - WEEK, due: true });
  });

  it.each([null, "junk", "0", String(NOW + 1)])("treats absent or invalid evidence %s as due", (value) => {
    expect(weeklyCleanupStatus(value, NOW)).toEqual({ lastCheck: null, due: true });
  });

  it("does not accept unavailable, incomplete, or empty scans", () => {
    expect(countsAsWeeklyCheck({ status: "unavailable", reason: "Offline" })).toBe(false);
    expect(countsAsWeeklyCheck({ status: "ready", caches: [] })).toBe(false);
    expect(countsAsWeeklyCheck({ status: "ready", caches: [{ id: "npm", state: "skipped" }] })).toBe(false);
    expect(countsAsWeeklyCheck({ status: "ready", caches: [{ id: "npm", state: "missing" }] })).toBe(true);
    expect(countsAsWeeklyCheck({ status: "ready", caches: [{ id: "npm", state: "measured", bytes: 0 }] })).toBe(true);
  });
});
