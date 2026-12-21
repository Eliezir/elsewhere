import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import type { NpmMaintenanceProbe } from "@vmc/shared";
vi.mock("./forwardLoop", () => ({ getForwardConfig: vi.fn(), getForwardRevision: vi.fn() }));
vi.mock("./ssh", () => ({ runSsh: vi.fn() }));

import { getForwardConfig, getForwardRevision } from "./forwardLoop";
import { runSsh } from "./ssh";
import { confirmAndMaintainNpm, NPM_MAINTENANCE_PYTHON, npmMaintenanceScript, runNpmMaintenance } from "./npmMaintenance";

it("blocks an A → B → A host generation change before dispatching apply", async () => {
  vi.stubEnv("ELSEWHERE_ENABLE_NPM_MAINTENANCE", "1");
  try {
    const target = { host: "wsl", user: "dev" };
    let revision = 1;
    vi.mocked(getForwardRevision).mockImplementation(() => revision);
    vi.mocked(getForwardConfig).mockReturnValue({ profileId: "a", kind: "pc", target, autoForward: true });
    vi.mocked(runSsh).mockReset().mockResolvedValueOnce({ code: 0, stdout: JSON.stringify(ready), stderr: "" });
    const result = await confirmAndMaintainNpm({ target, profileId: "a" }, () => true, async () => {
      revision += 2;
      return true;
    });
    expect(result).toEqual({ status: "blocked", reason: "changed" });
    expect(runSsh).toHaveBeenCalledTimes(1);
    expect(runSsh).toHaveBeenCalledWith(target, expect.any(String), { strictHostKey: true, timeout: 40_000, maxOutputBytes: 4_096 });
  } finally {
    vi.unstubAllEnvs();
  }
});

const fingerprint = "a".repeat(64);
const ready = { status: "ready", bytes: 4096, fingerprint } as const;
function harness() {
  return {
    current: vi.fn(() => true),
    confirm: vi.fn(async () => true),
    now: vi.fn(() => 0),
    probe: vi.fn<(mode: "prepare" | "apply", fingerprint?: string) => Promise<NpmMaintenanceProbe | null>>()
      .mockResolvedValueOnce(ready)
      .mockResolvedValueOnce({ status: "verified", remainingBytes: 2048 }),
  };
}

describe("npm maintenance consent", () => {
  it("does not dispatch an apply after a cancelled or expired dialog", async () => {
    const cancelled = harness();
    cancelled.confirm.mockResolvedValueOnce(false);
    expect(await runNpmMaintenance(cancelled)).toEqual({ status: "cancelled" });
    expect(cancelled.probe.mock.calls).toEqual([["prepare"]]);

    const expired = harness();
    expired.now.mockReturnValueOnce(0).mockReturnValueOnce(120_000);
    expect(await runNpmMaintenance(expired)).toEqual({ status: "blocked", reason: "expired" });
    expect(expired.probe.mock.calls).toEqual([["prepare"]]);
  });

  it("does not authorize work if the selection changes while confirming", async () => {
    const h = harness();
    h.confirm.mockImplementationOnce(async () => {
      h.current.mockReturnValue(false);
      return true;
    });
    expect(await runNpmMaintenance(h)).toEqual({ status: "blocked", reason: "changed" });
    expect(h.probe).toHaveBeenCalledTimes(1);
  });

  it("returns a scope-bound result only after confirmed success and measurement", async () => {
    const h = harness();
    expect(await runNpmMaintenance(h)).toEqual({ status: "verified", beforeBytes: 4096, remainingBytes: 2048 });
    expect(h.confirm).toHaveBeenCalledWith(4096);
    expect(h.probe.mock.calls).toEqual([["prepare"], ["apply", fingerprint]]);
  });

  it("does not ask to maintain a known-busy cache", async () => {
    const h = harness();
    h.probe.mockReset().mockResolvedValueOnce({ status: "blocked", reason: "activity" });
    expect(await runNpmMaintenance(h)).toEqual({ status: "blocked", reason: "activity" });
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("does not retry or report success after a lost apply or changed host", async () => {
    const h = harness();
    h.probe.mockReset().mockResolvedValueOnce(ready).mockRejectedValueOnce(new Error("lost"));
    expect(await runNpmMaintenance(h)).toEqual({ status: "unverified" });
    expect(h.probe).toHaveBeenCalledTimes(2);

    const changed = harness();
    changed.probe.mockReset().mockResolvedValueOnce(ready).mockImplementationOnce(async () => {
      changed.current.mockReturnValue(false);
      return { status: "verified", remainingBytes: 2048 };
    });
    expect(await runNpmMaintenance(changed)).toEqual({ status: "unverified" });
  });

  it("rejects invalid plan tokens and does not interpolate path data into the shell", () => {
    expect(() => npmMaintenanceScript("apply", "x' ; dummy")).toThrow("Invalid cache plan");
    expect(npmMaintenanceScript("apply", fingerprint)).toContain("'" + fingerprint + "'");
    expect(npmMaintenanceScript("prepare", "unused")).not.toContain("unused");
  });
});

describe("cache permission check", () => {
  it("accepts group-write only for the user's private group and always rejects other-write", () => {
    const fixture = String.raw`
import sys
from types import SimpleNamespace as M
namespace = {"__name__": "fixture"}
exec(compile(sys.stdin.read(), "maintenance.py", "exec"), namespace)
unsafe = namespace["unsafe_mode"]
assert not unsafe(M(st_mode=0o40755, st_gid=1000), private_gid=1000)
assert not unsafe(M(st_mode=0o40775, st_gid=1000), private_gid=1000)
assert not unsafe(M(st_mode=0o100664, st_gid=1000), private_gid=1000)
assert unsafe(M(st_mode=0o40775, st_gid=27), private_gid=1000)
assert unsafe(M(st_mode=0o40775, st_gid=1000), private_gid=-1)
assert unsafe(M(st_mode=0o40757, st_gid=1000), private_gid=1000)
assert unsafe(M(st_mode=0o100666, st_gid=1000), private_gid=1000)
print("PASS")
`;
    const result = spawnSync("python3", ["-I", "-c", fixture], {
      input: NPM_MAINTENANCE_PYTHON, encoding: "utf8", timeout: 8_000, maxBuffer: 16_384,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("PASS");
  });
});

describe.skipIf(process.platform !== "linux")("remote probe on disposable fixtures", () => {
  it("dispatches only on matching plans; checks busy, unsafe and uncertain paths without real exec", () => {
    const fixture = String.raw`
import os, sys, tempfile
from pathlib import Path
namespace = {"__name__": "fixture"}
exec(compile(sys.stdin.read(), "maintenance.py", "exec"), namespace)
maintain = namespace["maintain"]
inspect = namespace["inspect_paths"]
activity = namespace["activity"]
Blocked = namespace["Blocked"]
with tempfile.TemporaryDirectory(prefix="elsewhere-maintenance-test-") as scratch:
    home = Path(scratch) / "home"
    cache = home / ".npm"
    candidate = cache / "_cacache"
    candidate.mkdir(parents=True)
    data = candidate / "fixture"
    data.write_bytes(b"x" * 8192)
    calls = []
    paths = tuple(map(str, (home, cache, candidate)))
    def ok(*args):
        calls.append(args)
        return True
    same = dict(paths_fn=lambda: paths, probe_tool=lambda: ("node", "npm", []), busy_check=lambda _cache: None, execute=ok)
    ready = maintain("prepare", "", **same)
    assert ready["status"] == "ready" and ready["bytes"] > 0 and not calls
    assert maintain("apply", "wrong", **same) == {"status":"blocked","reason":"changed"} and not calls

    proc = Path(scratch) / "proc"
    fake = proc / "900000001"
    fake.mkdir(parents=True)
    (fake / "cmdline").write_bytes(b"npm install\0")
    assert maintain("apply", ready["fingerprint"], **dict(same, busy_check=lambda cache: activity(cache, str(proc)))) == {"status":"blocked","reason":"activity"} and not calls

    late = [0]
    def uncertain(_cache):
        late[0] += 1
        if late[0] == 2:
            raise Blocked("inspection")
    assert maintain("apply", ready["fingerprint"], **dict(same, busy_check=uncertain)) == {"status":"blocked","reason":"inspection"} and not calls

    link = candidate / "link"
    link.symlink_to(data)
    assert maintain("prepare", "", **same) == {"status":"blocked","reason":"unsafe"} and not calls
    link.unlink()
    ready = maintain("prepare", "", **same)

    n = [0]
    def changed(*args, **kwargs):
        n[0] += 1
        size, stamps = inspect(*args, **kwargs)
        return (size, ("different",)) if n[0] > 1 else (size, stamps)
    assert maintain("apply", ready["fingerprint"], **dict(same, inspect=changed)) == {"status":"blocked","reason":"changed"} and not calls

    assert maintain("apply", ready["fingerprint"], **same)["status"] == "verified"
    assert calls == [("node", "npm", str(cache), str(home))] and data.read_bytes() == b"x" * 8192
    assert maintain("apply", ready["fingerprint"], **dict(same, execute=lambda *_: False)) == {"status":"unverified"}
    print("PASS")
`;
    const result = spawnSync("python3", ["-I", "-c", fixture], {
      input: NPM_MAINTENANCE_PYTHON, encoding: "utf8", timeout: 8_000, maxBuffer: 16_384,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("PASS");
  });
});
