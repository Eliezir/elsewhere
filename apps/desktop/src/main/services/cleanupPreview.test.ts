import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CLEANUP_PREVIEW_SCRIPT, getCleanupPreview, interpretCleanupPreview } from "./cleanupPreview";

const fixture = (stdout: string, code = 0, stderr = "") => ({ code, stdout, stderr });
const complete = (...rows: string[]) => [...rows, "@@CLEANUP complete"].join("\n");

describe("cleanup preview", () => {
  it("runs only the static probe through the read-only SSH interface", async () => {
    const probe = vi.fn().mockResolvedValue(fixture(complete("@@CACHE npm bytes 0", "@@CACHE pip missing", "@@CACHE nodeGyp skipped")));
    const target = { host: "fixture", user: "tester" };
    await expect(getCleanupPreview(target, probe)).resolves.toEqual({
      status: "ready",
      caches: [{ id: "npm", state: "measured", bytes: 0 }, { id: "pip", state: "missing" }, { id: "nodeGyp", state: "skipped" }],
    });
    expect(probe).toHaveBeenCalledExactlyOnceWith(target, CLEANUP_PREVIEW_SCRIPT, { timeout: 30000 });
  });

  it("keeps valid empty results separate from errors and partial or malformed replies", () => {
    const empty = ["@@CACHE npm missing", "@@CACHE pip missing", "@@CACHE nodeGyp missing"];
    expect(interpretCleanupPreview(fixture(complete(...empty))).status).toBe("ready");
    for (const output of [
      complete(empty[0]!,empty[1]!),
      complete(...empty,empty[1]!),
      complete("@@CACHE npm bytes 9007199254740992",empty[1]!,empty[2]!),
      empty.join("\n"),
      "@@CLEANUP unsupported",
      "@@CLEANUP unsafe-home",
    ]) {
      expect(interpretCleanupPreview(fixture(output)).status).toBe("unavailable");
    }
    expect(interpretCleanupPreview(fixture("", 255, "Connection timed out")).status).toBe("unavailable");
  });

  it("reports the directory modification time and retains measurements when dates are unknown", () => {
    expect(interpretCleanupPreview(fixture(complete(
      "@@CACHE npm bytes 1 modified 1764000000",
      "@@CACHE pip bytes 2 modified unknown",
      "@@CACHE nodeGyp bytes 3 modified 9999999999999999999",
    )))).toEqual({
      status: "ready",
      caches: [
        { id: "npm", state: "measured", bytes: 1, modifiedAtMs: 1764000000000 },
        { id: "pip", state: "measured", bytes: 2 },
        { id: "nodeGyp", state: "measured", bytes: 3 },
      ],
    });
  });

  it.skipIf(process.platform !== "linux")("measures a synthetic cache and skips a symlink root without touching its destination", () => {
    const home = mkdtempSync(join(tmpdir(), "elsewhere-cleanup-fixture-"));
    try {
      mkdirSync(join(home, ".npm/_cacache"), { recursive: true });
      writeFileSync(join(home, ".npm/_cacache/item"), "fixture");
      mkdirSync(join(home, ".cache"));
      mkdirSync(join(home, "outside"));
      writeFileSync(join(home, "outside/marker"), "untouched");
      symlinkSync(join(home, "outside"), join(home, ".cache/pip"), "dir");
      // Run only the scan body against fixture paths; this Linux runner is not WSL.
      const body = CLEANUP_PREVIEW_SCRIPT.slice(CLEANUP_PREVIEW_SCRIPT.indexOf("measure() {"));
      const stdout = execFileSync("sh", ["-s"], { input: body, encoding: "utf8", env: { ...process.env, HOME: home } });
      expect(stdout).toMatch(/@@CACHE npm bytes [1-9]\d* modified \d+/);
      expect(stdout).toContain("@@CACHE pip skipped");
      expect(stdout).toContain("@@CACHE nodeGyp missing");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
