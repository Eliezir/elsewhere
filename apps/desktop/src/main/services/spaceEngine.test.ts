import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { SpaceItem, SpaceProject, SpaceReady } from "@vmc/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { engineScript, cleanSpace, scanSpace, type SpaceRunner } from "./space";
import { runLocal } from "./ssh";

// Runs the real engine with a throwaway home folder. Nothing outside it is ever a candidate.
let home = "";
const env = () => ({ ...process.env, HOME: home, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
const run: SpaceRunner = (_target, script, timeout) => runLocal("/usr/bin/env", [`HOME=${home}`, "GIT_CONFIG_NOSYSTEM=1", "/bin/sh", "-s"], { input: script, timeout });
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, env: env(), stdio: "pipe" }).toString();
const write = (path: string, text = "x") => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const big = "x".repeat(200_000);

function project(name: string, { push = true } = {}): string {
  const path = join(home, "code", name);
  write(join(path, "package.json"), "{}");
  write(join(path, "pnpm-lock.yaml"), "lock");
  write(join(path, ".gitignore"), "node_modules\ntarget\n.env\n.next\n");
  git(path, "init", "-q", "-b", "main");
  git(path, "add", ".");
  git(path, "commit", "-qm", "first");
  if (push) {
    const remote = join(home, ".remotes", `${name}.git`);
    mkdirSync(remote, { recursive: true });
    git(remote, "init", "-q", "--bare");
    git(path, "remote", "add", "origin", remote);
    git(path, "push", "-q", "-u", "origin", "main");
  }
  write(join(path, "node_modules", "dep", "index.js"), big);
  return path;
}

const scan = async () => {
  const result = await scanSpace(null, false, run);
  if (result.status !== "ready") throw new Error(result.reason);
  return result as SpaceReady;
};
const find = (data: SpaceReady, name: string): SpaceProject => {
  const found = data.projects.find((p) => p.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};
const clean = async (...items: SpaceItem[]) => {
  const result = await cleanSpace({ target: null, items }, run);
  if (result.status !== "done") throw new Error(result.reason);
  return result.results;
};
const partsOf = (p: SpaceProject): SpaceItem => ({ kind: "parts", id: p.id, parts: p.parts.map((part) => part.path) });
const remove = (p: SpaceProject, name = p.name): SpaceItem => ({ kind: "project", id: p.id, name, state: p.state });

describe("space engine", { timeout: 60_000 }, () => {
  beforeAll(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), "space-home-")));
    execFileSync("git", ["config", "--file", join(home, ".gitconfig"), "protocol.file.allow", "always"]);
  });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it("clears only dependency and build folders that git ignores and a lockfile can restore", async () => {
    const good = project("good one's $(x)");
    write(join(good, "src-tauri", "Cargo.toml"));
    write(join(good, "src-tauri", "target", "debug", "app"), big);
    write(join(good, "docs", "target", "keep.txt"));
    const tracked = project("tracked");
    git(tracked, "add", "-f", "node_modules/dep/index.js");
    git(tracked, "commit", "-qm", "vendored");
    const noLock = project("nolock");
    rmSync(join(noLock, "pnpm-lock.yaml"));
    const linked = project("linked");
    rmSync(join(linked, "node_modules"), { recursive: true });
    write(join(home, "elsewhere-data", "precious.txt"));
    symlinkSync(join(home, "elsewhere-data"), join(linked, "node_modules"));

    const data = await scan();
    const row = find(data, "good one's $(x)");
    expect(row.parts.map((p) => [p.path, p.kind]).sort()).toEqual([["node_modules", "deps"], ["src-tauri/target", "build"]]);
    expect(row.parts.every((p) => p.bytes >= 200_000)).toBe(true);
    for (const name of ["tracked", "nolock", "linked"]) expect(find(data, name).parts).toEqual([]);

    const [result] = await clean(partsOf(row));
    expect(result?.state).toBe("cleaned");
    expect(result?.freedBytes).toBeGreaterThan(400_000);
    expect(existsSync(join(good, "node_modules"))).toBe(false);
    expect(existsSync(join(good, "src-tauri", "target"))).toBe(false);
    expect(existsSync(join(good, "docs", "target", "keep.txt"))).toBe(true);
    expect(existsSync(join(good, "package.json"))).toBe(true);
    // Asking for a folder that doesn't pass the checks does nothing.
    const refused = await clean({ kind: "parts", id: find(data, "tracked").id, parts: ["node_modules", "..", "../good one's $(x)"] });
    expect(refused[0]?.state).toBe("skipped");
    expect(existsSync(join(tracked, "node_modules", "dep", "index.js"))).toBe(true);
    expect(existsSync(join(home, "elsewhere-data", "precious.txt"))).toBe(true);
  });

  it("skips projects used recently in a routine, and projects a process runs in", async () => {
    const path = project("busy");
    const row = find(await scan(), "busy");
    expect((await clean({ ...partsOf(row), minIdleDays: 30 } as SpaceItem))[0]).toMatchObject({ state: "skipped", reason: "Used recently" });
    const { spawn } = await import("node:child_process");
    const child = spawn("sleep", ["30"], { cwd: path });
    try {
      const busy = find(await scan(), "busy");
      expect(busy.inUse).toBe("sleep");
      expect((await clean(partsOf(row)))[0]).toMatchObject({ state: "skipped", reason: "In use by sleep" });
    } finally {
      child.kill();
    }
    expect(existsSync(join(path, "node_modules"))).toBe(true);
  });

  it("leaves a project alone when something starts in it while the others are cleared", async () => {
    const [first, last] = [project("batch-a"), project("batch-z")];
    const names = ["batch-a", "batch-b", "batch-c", "batch-d", "batch-e", "batch-z"];
    names.slice(1, -1).forEach((name) => project(name));
    const data = await scan();
    const { spawn } = await import("node:child_process");
    const child = spawn("sh", ["-c", 'while [ -e "$FIRST/node_modules" ]; do :; done; cd "$LAST" && exec sleep 30'], { cwd: "/", env: { ...process.env, FIRST: first, LAST: last } });
    try {
      const results = await clean(...names.map((name) => partsOf(find(data, name))));
      expect(results[0]).toMatchObject({ state: "cleaned" });
      expect(results.at(-1)).toMatchObject({ state: "skipped", reason: "In use by sleep" });
    } finally {
      child.kill();
    }
    expect(existsSync(join(last, "node_modules"))).toBe(true);
  });

  it("refuses to remove a project that holds work found nowhere else", async () => {
    write(join(project("changed"), "new.txt"));
    const stashed = project("stashed");
    write(join(stashed, "package.json"), "{ }");
    git(stashed, "stash");
    const branch = project("branch");
    git(branch, "checkout", "-qb", "idea");
    git(branch, "commit", "-q", "--allow-empty", "-m", "idea");
    git(branch, "checkout", "-q", "main");
    project("noremote", { push: false });
    const outer = project("outer");
    write(join(outer, ".gitignore"), "node_modules\ninner\n");
    git(outer, "commit", "-qam", "ignore");
    git(outer, "push", "-q");
    mkdirSync(join(outer, "inner"));
    git(join(outer, "inner"), "init", "-q");
    const data = await scan();
    const expected = { changed: "1 uncommitted change", stashed: "1 stash", branch: "1 commit not pushed", noremote: "Has no remote", outer: "Contains another repository" };
    for (const [name, blocker] of Object.entries(expected)) {
      const row = find(data, name);
      expect(row.blockers).toContain(blocker);
      expect((await clean(remove(row)))[0]?.state).toBe("skipped");
      expect(existsSync(join(home, "code", name, "package.json"))).toBe(true);
    }
  });

  it("asks the remote before removing, because local copies of its branches can be out of date", async () => {
    const path = project("stale");
    git(path, "checkout", "-qb", "feature");
    git(path, "commit", "-q", "--allow-empty", "-m", "feature");
    git(path, "push", "-q", "-u", "origin", "feature");
    // Deleted on the remote by someone else. This checkout still has origin/feature.
    git(join(home, ".remotes", "stale.git"), "branch", "-D", "feature");
    const row = find(await scan(), "stale");
    expect(row.blockers).toEqual([]);
    expect((await clean(remove(row)))[0]).toMatchObject({ state: "skipped", reason: "1 commit not on its remote" });
    rmSync(join(home, ".remotes", "stale.git"), { recursive: true });
    expect((await clean(remove(row)))[0]?.reason).toMatch(/Couldn't reach its remote/);
    expect(existsSync(path)).toBe(true);
  });

  it("removes a pushed project only with the right name and when nothing changed since the scan", async () => {
    const path = project("finished");
    write(join(path, ".env"), "SECRET=1");
    const row = find(await scan(), "finished");
    expect(row).toMatchObject({ blockers: [], extras: [".env"], extraCount: 1 });
    expect((await clean(remove(row, "other")))[0]?.reason).toBe("The name doesn't match");
    write(join(path, ".next", "notes.txt"));
    rmSync(join(path, "package.json"));
    expect((await clean(remove(row)))[0]?.state).toBe("skipped");
    git(path, "checkout", "-q", "package.json");
    write(join(path, ".env.local"));
    write(join(path, ".git", "info", "exclude"), ".env.local\n");
    expect((await clean(remove(row)))[0]?.reason).toMatch(/changed since the scan/);
    const [result] = await clean(remove(find(await scan(), "finished")));
    expect(result?.state).toBe("cleaned");
    expect(existsSync(path)).toBe(false);
    expect(existsSync(join(home, "code", "good one's $(x)", "package.json"))).toBe(true);
  });

  it("removes a worktree and keeps its branch, and protects the checkout it belongs to", async () => {
    const main = project("main-checkout");
    const tree = join(home, "code", "tree");
    git(main, "worktree", "add", "-q", "-b", "side", tree);
    git(tree, "commit", "-q", "--allow-empty", "-m", "side work");
    const data = await scan();
    expect(find(data, "main-checkout").blockers).toContain("1 worktree uses it");
    expect(find(data, "tree")).toMatchObject({ linked: true, branch: "side", blockers: [] });
    git(tree, "checkout", "-q", "--detach");
    git(tree, "commit", "-q", "--allow-empty", "-m", "on no branch");
    const detached = find(await scan(), "tree");
    expect(detached.blockers).toEqual(["1 commit on no branch"]);
    git(tree, "checkout", "-q", "side");
    expect((await clean(remove(find(await scan(), "tree"))))[0]?.state).toBe("cleaned");
    expect(existsSync(tree)).toBe(false);
    expect(git(main, "log", "-1", "--format=%s", "side").trim()).toBe("side work");
  });

  it("removes several at once and leaves only the ones that changed", async () => {
    const main = project("batch-main");
    for (const name of ["batch-a", "batch-b"]) git(main, "worktree", "add", "-q", "-b", name, join(home, "code", name));
    const plain = project("batch-plain");
    const edited = project("batch-edited");
    const data = await scan();
    const items = ["batch-a", "batch-edited", "batch-b", "batch-plain"].map((name) => remove(find(data, name)));
    write(join(edited, "new.txt"));
    const results = await clean(partsOf(find(data, "batch-main")), ...items);
    expect(results.map((r) => r.state)).toEqual(["cleaned", "cleaned", "skipped", "cleaned", "cleaned"]);
    expect(results[2]?.reason).toBe("1 uncommitted change");
    for (const path of [join(home, "code", "batch-a"), join(home, "code", "batch-b"), plain]) expect(existsSync(path)).toBe(false);
    expect(existsSync(join(edited, "new.txt"))).toBe(true);
    expect(existsSync(join(main, "package.json"))).toBe(true);
    expect(git(main, "branch", "--list", "batch-*").match(/batch-[ab]/g)).toEqual(["batch-a", "batch-b"]);
  });

  it("starts no new item once its time is up", async () => {
    const path = project("late");
    const item = remove(find(await scan(), "late"));
    const { stdout } = await run(null, engineScript({ op: "clean", items: [item], seconds: 0 }), 60_000);
    expect(stdout).toContain("Not reached in time");
    expect(existsSync(path)).toBe(true);
  });

  it("empties a cache but keeps its folder, and refuses one behind a symlink", async () => {
    write(join(home, ".npm", "_cacache", "content", "a"), big);
    mkdirSync(join(home, ".bun", "install"), { recursive: true });
    symlinkSync(join(home, "elsewhere-data"), join(home, ".bun", "install", "cache"));
    const data = await scan();
    expect(data.caches.find((c) => c.id === "bun")?.blocked).toBe("Skipped by a safety check");
    const results = await clean({ kind: "cache", id: "npm" }, { kind: "cache", id: "bun" }, { kind: "cache", id: "../../x" });
    expect(results[1]?.state).toBe("skipped");
    expect(results[2]).toMatchObject({ state: "skipped", reason: "Not found" });
    // An npm install running on this computer blocks it, which is right, so accept both.
    if (results[0]?.state === "cleaned") expect(existsSync(join(home, ".npm", "_cacache", "content"))).toBe(false);
    else expect(results[0]?.reason).toBe("In use");
    expect(existsSync(join(home, ".npm", "_cacache"))).toBe(true);
    expect(existsSync(join(home, "elsewhere-data", "precious.txt"))).toBe(true);
  });

  it("dates a project by its files and commits, not by ignored files", async () => {
    const path = project("old");
    const old = new Date("2025-01-01T00:00:00Z");
    for (const file of ["package.json", "pnpm-lock.yaml", ".gitignore", ".git/logs/HEAD"]) utimesSync(join(path, file), old, old);
    expect(find(await scan(), "old").lastUsedAt).toBe(old.getTime());
  });
});
