import { describe, expect, it, vi } from "vitest";
import { cacheCleanScript, cleanWslCaches, interpretCacheClean } from "./cacheCleanup";

const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" }) as never;
const target = { host: "pc", user: "me" };

describe("WSL cache cleanup", () => {
  it("only includes known caches, once each, and keeps the WSL home guard", () => {
    const { script, ids } = cacheCleanScript(["npm", "npm", "../etc", "nodeGyp", 3]);
    expect(ids).toEqual(["npm", "nodeGyp"]);
    expect(script).toContain("@@CLEANUP unsafe-home");
    expect(script).toContain("clean 'npm' '.npm' '_cacache'");
    expect(script).toContain("clean 'nodeGyp' '.cache' 'node-gyp'");
    expect(script).not.toContain("clean 'pip'");
    expect(script).toContain("-mindepth 1 -maxdepth 1 -xdev -exec rm -rf --one-file-system");
  });

  it("reads per-cache outcomes and free space", () => {
    const result = interpretCacheClean(ok("@@CLEAN npm cleaned 3400000000\n@@CLEAN pip busy\n@@CLEAN nodeGyp missing\n@@FREE 1000\n@@CLEANUP complete\n"), ["npm", "pip", "nodeGyp"]);
    expect(result).toEqual({ status: "done", freeBytes: 1024000, results: [
      { id: "npm", state: "cleaned", freedBytes: 3400000000 }, { id: "pip", state: "busy" }, { id: "nodeGyp", state: "missing" },
    ] });
  });

  it("reports unknown lines and an interrupted run as failed, and refuses an unsafe home", () => {
    expect(interpretCacheClean(ok("@@CLEAN npm cleaned 5\n@@CLEAN pip ???\n"), ["npm", "pip"])).toMatchObject({
      status: "done", results: [{ id: "npm", state: "cleaned", freedBytes: 5 }, { id: "pip", state: "failed" }],
    });
    expect(interpretCacheClean(ok("@@CLEANUP unsafe-home\n"), ["npm"]).status).toBe("unavailable");
  });

  it("does nothing without a choice and never runs two cleanups for one PC at once", async () => {
    const probe = vi.fn();
    expect(await cleanWslCaches(target, [], probe)).toMatchObject({ status: "unavailable" });
    expect(probe).not.toHaveBeenCalled();
    let release: (value: unknown) => void = () => undefined;
    const slow = vi.fn(() => new Promise((resolve) => { release = resolve; }));
    const first = cleanWslCaches(target, ["npm"], slow as never);
    expect(await cleanWslCaches(target, ["pip"], slow as never)).toMatchObject({ status: "unavailable" });
    release(ok("@@CLEAN npm cleaned 1\n@@CLEANUP complete\n"));
    expect((await first).status).toBe("done");
  });

  it("treats only downloading npm commands as using the npm cache", () => {
    const pattern = /clean 'npm' '\.npm' '_cacache' '([^']+)'/.exec(cacheCleanScript(["npm"]).script)?.[1] ?? "";
    const busy = new RegExp(pattern);
    for (const line of ["npm install", "npm ci --silent", "/usr/bin/npm i left-pad", "npx vite", "node /x/npm-cli.js install", "npm exec tsx"]) expect(busy.test(line), line).toBe(true);
    for (const line of ["npm run dev:renderer", "node /x/pnpm exec playwright test", "pnpm install", "yarn add x", "vim npm-notes.md"]) expect(busy.test(line), line).toBe(false);
  });
});
