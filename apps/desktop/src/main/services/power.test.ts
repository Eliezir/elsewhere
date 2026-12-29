import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CANCEL_SCRIPT, launchScript, powerAction, powerJob, type PowerDeps } from "./power";

const target = { host: "pc", user: "u" };

function deps(reasons: string[], reachable = true) {
  const calls: string[] = [];
  const value: PowerDeps = {
    checkBusy: async () => ({ reachable, reasons, error: reachable ? null : "no route" }),
    stopSharing: async () => void calls.push("stopSharing"),
    launch: async (_target, action) => {
      calls.push(`launch:${action}`);
      return true;
    },
  };
  return { value, calls };
}

describe("power actions", () => {
  it("builds the right Windows command for each action", () => {
    expect(powerJob("sleep")).toContain("SetSuspendState");
    expect(powerJob("shutdown")).toContain("shutdown.exe /s /t 30");
    expect(powerJob("restart")).toContain("shutdown.exe /r /t 30");
    expect(powerJob("shutdown")).toContain("shutdown /a");
    expect(launchScript("sleep")).toContain("setsid nohup");
    expect(launchScript("sleep")).toContain("@@STARTED");
  });

  it("stops keyboard sharing first, then launches", async () => {
    const { value, calls } = deps([]);
    expect((await powerAction(target, "sleep", false, value)).ok).toBe(true);
    expect(calls).toEqual(["stopSharing", "launch:sleep"]);
  });

  it("refuses while an agent or build runs, and goes ahead when forced", async () => {
    const refused = deps(["a build or test is running"]);
    expect(await powerAction(target, "shutdown", false, refused.value)).toMatchObject({ ok: false, busy: true, reason: "a build or test is running" });
    expect(refused.calls).toEqual([]);
    const forced = deps(["a build or test is running"]);
    expect((await powerAction(target, "restart", true, forced.value)).ok).toBe(true);
    expect(forced.calls).toEqual(["stopSharing", "launch:restart"]);
  });

  it("reports an unreachable host without touching anything", async () => {
    const { value, calls } = deps([], false);
    expect(await powerAction(target, "sleep", false, value)).toMatchObject({ ok: false, error: "no route" });
    expect(calls).toEqual([]);
  });
});

describe.runIf(process.platform === "linux")("cancelling a shutdown", () => {
  /** A stand-in for Windows: `/s` and `/r` leave a pending shutdown, `/a` removes it or fails. */
  function pretendWindows() {
    const dir = mkdtempSync(join(tmpdir(), "vmc-power-"));
    const pending = join(dir, "pending");
    writeFileSync(join(dir, "shutdown.exe"), `#!/bin/sh\nif [ "$1" = /a ]; then rm "${pending}" 2>/dev/null; else touch "${pending}"; fi\n`, { mode: 0o755 });
    const run = (script: string) => execFileSync("sh", ["-s"], { encoding: "utf8", input: script.replaceAll("/mnt/c/Windows/System32/shutdown.exe", join(dir, "shutdown.exe")).replaceAll("/tmp/vmc-power.sh", join(dir, "job.sh")) });
    return { run, pending, done: () => rmSync(dir, { recursive: true, force: true }) };
  }
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("works before Windows has heard of it", async () => {
    const pc = pretendWindows();
    pc.run(launchScript("shutdown"));
    expect(pc.run(CANCEL_SCRIPT)).toContain("@@CANCELLED");
    await wait(4_000);
    expect(existsSync(pc.pending)).toBe(false);
    pc.done();
  }, 10_000);

  it("works in the instant the shutdown is starting", async () => {
    const pc = pretendWindows();
    pc.run(`(sleep 0.4; ${launchScript("shutdown")}) >/dev/null 2>&1 &\n`);
    expect(pc.run(CANCEL_SCRIPT)).toContain("@@CANCELLED");
    await wait(4_000);
    expect(existsSync(pc.pending)).toBe(false);
    pc.done();
  }, 10_000);

  it("works while Windows warns, and says when there was nothing to stop", async () => {
    const pc = pretendWindows();
    pc.run(launchScript("restart"));
    await wait(3_800);
    expect(existsSync(pc.pending)).toBe(true);
    expect(pc.run(CANCEL_SCRIPT)).toContain("@@CANCELLED");
    expect(existsSync(pc.pending)).toBe(false);
    expect(pc.run(CANCEL_SCRIPT)).toContain("@@NOTHING");
    pc.done();
  }, 10_000);
});
