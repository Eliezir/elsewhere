import type { ForwardConfig } from "@vmc/shared";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { installNotifications } from "./notifications";
import { weeklyCleanup } from "./weeklyCleanup";

const mocked = vi.hoisted(() => ({
  config: { kind: "pc", target: { host: "fixture", user: "dev" }, autoForward: false, name: "Fixture PC" } as ForwardConfig,
  notifyDisk: true,
  runSsh: vi.fn(),
  shown: vi.fn(),
  click: null as (() => void) | null,
}));
vi.mock("electron", () => ({
  Notification: class extends EventEmitter {
    constructor(private readonly options: { title: string; body: string }) { super(); }
    static isSupported() { return true; }
    show() {
      mocked.click = () => { this.emit("click"); };
      mocked.shown(this.options);
      this.emit("show");
    }
  },
}));
vi.mock("./forwardLoop", () => ({ getForwardConfig: () => mocked.config }));
vi.mock("./prefs", () => ({ getPrefs: () => ({ notifyDisk: mocked.notifyDisk }) }));
vi.mock("./ssh", () => ({
  runSsh: mocked.runSsh,
  describeSshFailure: () => "unavailable",
}));

it("scans and persists a synthetic review, and its native notification opens Storage", async () => {
  const home = await mkdtemp(join(tmpdir(), "elsewhere-weekly-cleanup-test-"));
  const state = join(home, "weekly-cleanup-v1.json");
  vi.stubEnv("VMC_HOME", home);
  const navigate = vi.fn();
  installNotifications(navigate);
  mocked.runSsh.mockResolvedValue({
    code: 0,
    stderr: "",
    stdout: "@@CACHE npm bytes 805306368 modified 1764000000\n@@CACHE pip missing\n@@CACHE nodeGyp missing\n@@FREE 5242880\n@@CLEANUP complete\n",
  });
  try {
    mocked.notifyDisk = false;
    await weeklyCleanup.tick();
    expect(mocked.runSsh).not.toHaveBeenCalled();
    mocked.notifyDisk = true;
    mocked.config.kind = "vm";
    await weeklyCleanup.tick();
    expect(mocked.runSsh).not.toHaveBeenCalled();
    mocked.config.kind = "pc";
    await weeklyCleanup.tick();
    expect(mocked.runSsh).toHaveBeenCalledOnce();
    expect(mocked.runSsh).toHaveBeenCalledWith(mocked.config.target, expect.stringContaining("df -Pk"), { timeout: 30000 });
    expect(mocked.shown).toHaveBeenCalledExactlyOnceWith({
      body: "5 GiB free in WSL. 1 cache folder to review. Nothing was deleted.",
      title: "Review WSL storage on Fixture PC",
    });
    mocked.click?.();
    mocked.click?.();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("storage");
    const review = await weeklyCleanup.read({ host: "fixture", user: "dev" });
    expect(review?.caches[0]).toEqual({ id: "npm", state: "measured", bytes: 805306368, modifiedAtMs: 1764000000000 });
    expect(review?.freeBytes).toBe(5 * 1024 ** 3);
    expect(JSON.parse(await readFile(state, "utf8"))).toHaveLength(1);
    await weeklyCleanup.tick();
    expect(mocked.runSsh).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("loads legacy and invalid modification dates without losing the saved review", async () => {
  const home = await mkdtemp(join(tmpdir(), "elsewhere-legacy-cleanup-test-"));
  vi.stubEnv("VMC_HOME", home);
  const target = { host: "legacy-fixture", user: "dev" };
  const at = 1764000000000;
  try {
    await writeFile(join(home, "weekly-cleanup-v1.json"), JSON.stringify([[JSON.stringify([target.host, target.user]), {
      at,
      freeBytes: null,
      caches: [
        { id: "npm", state: "measured", bytes: 1 },
        { id: "pip", state: "measured", bytes: 2, modifiedAtMs: "invalid" },
        { id: "nodeGyp", state: "measured", bytes: 3, modifiedAtMs: 9e15 },
      ],
    }]]));
    await expect(weeklyCleanup.read(target)).resolves.toEqual({
      at,
      freeBytes: null,
      caches: [
        { id: "npm", state: "measured", bytes: 1 },
        { id: "pip", state: "measured", bytes: 2 },
        { id: "nodeGyp", state: "measured", bytes: 3 },
      ],
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
