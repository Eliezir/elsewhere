import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({
  revision: 1,
  current: { kind: "pc", profileId: "a", target: { host: "wsl", user: "dev" } },
  probe: vi.fn(),
}));
vi.mock("./forwardLoop", () => ({
  getForwardConfig: () => host.current, getForwardRevision: () => host.revision,
}));
vi.mock("./ssh", () => ({ runSsh: host.probe }));

import {
  interpretProjectDependencyRows, PROJECT_DEPENDENCY_PYTHON, projectDependencyScript, scanProjectDependencies,
} from "./projectDependencies";

it("rejects incomplete, reordered, unexpected, and unsafe result rows", () => {
  const missing = { path: "~/a", state: "missing" };
  const measured = { path: "~/b", state: "measured", bytes: 20, modifiedAtMs: 1000, lockfiles: ["pnpm-lock.yaml"] };
  const roots = ["~/a", "~/b"];
  expect(interpretProjectDependencyRows(JSON.stringify([missing, measured]), roots)).toMatchObject({ status: "ready" });
  for (const rows of [[missing], [measured, missing], [missing, { ...measured, lockfiles: ["../../elsewhere"] }]]) {
    expect(interpretProjectDependencyRows(JSON.stringify(rows), roots)).toMatchObject({ status: "unavailable" });
  }
  expect(interpretProjectDependencyRows("garbage", roots)).toMatchObject({ status: "unavailable" });
});

it("passes configured paths only as base64 data, not as shell instructions", () => {
  const path = "~/code/a'$(exit); o\u00ed";
  const script = projectDependencyScript([path]);
  const argv = /python3 -I - '([A-Za-z0-9+/=]+)'/.exec(script)?.[1];
  expect(Buffer.from(argv!, "base64").toString("utf8")).toBe(JSON.stringify([path]));
  expect(script).not.toContain(path);
});

it("does not run a probe for another profile and discards old results after a host swap", async () => {
  const input = { profileId: "a", target: { host: "wsl", user: "dev" }, roots: ["~/a"] };
  host.probe.mockClear();
  expect(await scanProjectDependencies({ ...input, profileId: "b" })).toMatchObject({ status: "unavailable" });
  expect(host.probe).not.toHaveBeenCalled();
  let complete!: (answer: { code: number; stdout: string }) => void;
  host.probe.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
  const pending = scanProjectDependencies(input);
  expect(host.probe).toHaveBeenCalledWith(input.target, expect.any(String),
    { strictHostKey: true, timeout: 16_000, maxOutputBytes: 16_384 });
  host.revision += 2; // A → B → A retains the same profile/target but not the generation.
  complete({ code: 0, stdout: JSON.stringify([{ path: "~/a", state: "missing" }]) });
  expect(await pending).toMatchObject({ status: "unavailable", message: "The selected host changed. Scan again." });
});

describe.skipIf(process.platform !== "linux")("read-only filesystem fixture", () => {
  it("measures only selected node_modules; skips links, mounts, and incomplete traversals", () => {
    const fixture = String.raw`
import json, os, sys, tempfile
from pathlib import Path
namespace = {"__name__": "fixture"}
exec(compile(sys.stdin.read(), "inventory.py", "exec"), namespace)
scan = namespace["scan_projects"]
with tempfile.TemporaryDirectory(prefix="elsewhere-deps-test-") as scratch:
    home = Path(scratch) / "home"
    home.mkdir()
    outside = Path(scratch) / "outside"
    outside.mkdir()
    marker = outside / "outside-secret"
    marker.write_bytes(os.urandom(64 * 1024))
    project = home / "a'; echo hostile"
    [p.mkdir(parents=True) for p in (project / "node_modules" / "dep", home / "missing-deps", home / "linked", home / "invalid")]
    (project / "package.json").write_text("{}")
    (project / "pnpm-lock.yaml").write_text("lock")
    installed = project / "node_modules" / "dep" / "index.js"
    installed.write_bytes(os.urandom(8 * 1024))
    os.link(installed, project / "node_modules" / "duplicate")
    (project / "node_modules" / "outside").symlink_to(outside, target_is_directory=True)
    (home / "missing-deps" / "package.json").write_text("{}")
    (home / "linked" / "package.json").write_text("{}")
    (home / "linked" / "node_modules").symlink_to(outside, target_is_directory=True)
    (home / "outside-link").symlink_to(project, target_is_directory=True)
    configured = "~/" + project.name
    roots = [configured, "~/missing-deps", "~/outside-link", "~/linked", str(outside), "~/invalid"]
    initial = scan(str(home), roots, [])
    expected = sum(p.lstat().st_blocks * 512 for p in [project / "node_modules", installed.parent, installed, project / "node_modules" / "outside"])
    assert initial[0]["bytes"] == expected
    assert initial[0]["modifiedAtMs"] == (project / "node_modules").stat().st_mtime_ns // 1_000_000
    assert scan(str(home), [configured], [str(installed.parent)])[0]["reason"] == "unsafe"
    assert scan(str(home), [configured], [], entry_limit=1)[0]["reason"] == "limit"
    assert scan(str(home), [configured], [], seconds=0)[0]["reason"] == "limit"
    assert marker.stat().st_size == 65536 and installed.exists()
    print(json.dumps(initial))
`;
    const result = spawnSync("python3", ["-I", "-c", fixture], {
      input: PROJECT_DEPENDENCY_PYTHON, encoding: "utf8", timeout: 8_000, maxBuffer: 16_384,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject([
      { state: "measured", lockfiles: ["pnpm-lock.yaml"] },
      { state: "missing" },
      { state: "skipped", reason: "unsafe" },
      { state: "skipped", reason: "unsafe" },
      { state: "skipped", reason: "outside-home" },
      { state: "skipped", reason: "not-package" },
    ]);
  });
});
