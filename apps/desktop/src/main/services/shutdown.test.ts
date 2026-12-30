import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { buildArmScript, DISARM_SCRIPT, parseShutdownStatus, RESTORE_SCRIPT, STATUS_SCRIPT, WATCHER_SCRIPT } from "./shutdown";

const homes: string[] = [];

function fakeHome(): string {
  const home = mkdtempSync(join(tmpdir(), "vmc-shutdown-"));
  homes.push(home);
  mkdirSync(join(home, ".claude", "projects", "p"), { recursive: true });
  return home;
}

function killGroup(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid);
  } catch {
    process.exitCode = process.exitCode ?? 0;
  }
}

function runWatcher(home: string, idle: number, grace: number, action = "shutdown", pattern = "no-such-process-xyz", ...more: string[]) {
  writeFileSync(join(home, "watch.sh"), WATCHER_SCRIPT);
  const child = spawn("sh", [join(home, "watch.sh"), String(idle), String(grace), action, ...more], {
    env: { ...process.env, HOME: home, VMC_POLL: "1", VMC_BUSY_PATTERN: pattern, VMC_LOAD_LIMIT: "100000", VMC_SHUTDOWN_CMD: `touch "${home}/fired"`, VMC_ABORT_CMD: `touch "${home}/aborted"`, VMC_SLEEP_CMD: `touch "${home}/slept"`, VMC_GAP: "3" },
    detached: true,
    stdio: "ignore",
  });
  return Object.assign(() => {
    if (child.pid) {
      try {
        process.kill(-child.pid);
      } catch {
        return;
      }
    }
  }, { child });
}

/** The parts of T3 Code's database the watcher looks at. */
function t3Database(home: string, { run, pending = 0, asking = false, minutesAgo = 0 }: { run: string; pending?: number; asking?: boolean; minutesAgo?: number }) {
  mkdirSync(join(home, ".t3", "userdata"), { recursive: true });
  const db = new DatabaseSync(join(home, ".t3", "userdata", "statev2.sqlite"));
  db.exec(`CREATE TABLE orchestration_v2_projection_runs (thread_id, status);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id, status);
    CREATE TABLE orchestration_v2_projection_provider_threads (thread_id, updated_at, payload_json)`);
  db.prepare("INSERT INTO orchestration_v2_projection_runs VALUES ('a', ?)").run(run);
  if (asking) db.exec("INSERT INTO orchestration_v2_projection_runtime_requests VALUES ('a', 'pending')");
  db.prepare("INSERT INTO orchestration_v2_projection_provider_threads VALUES ('a', ?, ?)").run(new Date(Date.now() - minutesAgo * 60_000).toISOString(), JSON.stringify({ pendingBackgroundTasks: Array(pending).fill({}) }));
  db.close();
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  while (homes.length > 0) rmSync(homes.pop() as string, { recursive: true, force: true });
});

describe("shutdown watcher", () => {
  it("fires the shutdown command once nothing has been written for the idle window", async () => {
    const home = fakeHome();
    const transcript = join(home, ".claude", "projects", "p", "a.jsonl");
    writeFileSync(transcript, "{}");
    const old = new Date(Date.now() - 3600 * 1000);
    utimesSync(transcript, old, old);
    const stop = runWatcher(home, 5, 1);
    try {
      await wait(1500);
      expect(existsSync(join(home, "fired"))).toBe(false);
    } finally {
      stop();
    }
    const stop0 = runWatcher(home, 0, 1);
    try {
      for (let i = 0; i < 20 && !existsSync(join(home, "fired")); i += 1) await wait(500);
      expect(existsSync(join(home, "fired"))).toBe(true);
    } finally {
      stop0();
    }
  }, 20000);

  it("stays quiet while an agent transcript was written inside the window", async () => {
    const home = fakeHome();
    writeFileSync(join(home, ".claude", "projects", "p", "live.jsonl"), "{}");
    const stop = runWatcher(home, 5, 1);
    try {
      await wait(4000);
      expect(existsSync(join(home, "fired"))).toBe(false);
    } finally {
      stop();
    }
  }, 15000);
});

describe("when everything finishes", () => {
  const state = (home: string) => { try { return readFileSync(join(home, ".vmc", "shutdown", "state"), "utf8"); } catch { return null; } };
  const until = async (done: () => boolean, ms = 12_000) => { for (let i = 0; i < ms / 100 && !done(); i += 1) await wait(100); return done(); };

  it("shuts down one time and stops watching, also when that was called off on the PC", async () => {
    const home = fakeHome();
    const stop = runWatcher(home, 0, 1, "shutdown", undefined, "once");
    try {
      expect(await until(() => existsSync(join(home, "fired")))).toBe(true);
      expect(state(home)).toMatch(/^once=1$/m);
      expect(await until(() => stop.child.exitCode === 0)).toBe(true);
      expect(state(home)).toBeNull();
    } finally {
      stop();
    }
  }, 30_000);

  it.each([
    ["a chat is running", { run: "running" }, true],
    ["a chat waits for a command in the background", { run: "completed", pending: 1 }, true],
    ["a command was left running hours ago", { run: "completed", pending: 1, minutesAgo: 180 }, false],
    ["the chat waits for an answer", { run: "waiting", asking: true }, false],
    ["every chat is done", { run: "completed" }, false],
  ])("when %s", async (_, chat, stays) => {
    const home = fakeHome();
    t3Database(home, chat);
    const stop = runWatcher(home, 0, 1, "shutdown", undefined, "once");
    try {
      if (stays) expect(await until(() => /^why=agent$/m.test(state(home) ?? ""))).toBe(true);
      expect(await until(() => existsSync(join(home, "fired")), stays ? 2_500 : 12_000)).toBe(!stays);
    } finally {
      stop();
    }
  }, 20_000);

  it("calls the shutdown off when work starts during the warning", async () => {
    const home = fakeHome();
    const stop = runWatcher(home, 0, 6, "shutdown", undefined, "once");
    try {
      expect(await until(() => existsSync(join(home, "fired")))).toBe(true);
      writeFileSync(join(home, ".claude", "projects", "p", "new.jsonl"), "{}");
      expect(await until(() => existsSync(join(home, "aborted")))).toBe(true);
      expect(await until(() => /^state=watching$/m.test(state(home) ?? ""))).toBe(true);
      expect(stop.child.exitCode).toBeNull();
    } finally {
      stop();
    }
  }, 30_000);

  it("gives up after the PC slept, so waking it doesn't end in a shutdown", async () => {
    const home = fakeHome();
    const stop = runWatcher(home, 1, 1, "shutdown", undefined, "once");
    try {
      expect(await until(() => state(home) !== null)).toBe(true);
      process.kill(-(stop.child.pid as number), "SIGSTOP");
      await wait(5_000);
      process.kill(-(stop.child.pid as number), "SIGCONT");
      expect(await until(() => stop.child.exitCode === 0)).toBe(true);
      expect(existsSync(join(home, "fired"))).toBe(false);
    } finally {
      stop();
    }
  }, 30_000);
});

describe("sleep mode", () => {
  it("sleeps instead of shutting down once the warning passes quietly", async () => {
    const home = fakeHome();
    const stop = runWatcher(home, 0, 2, "sleep");
    try {
      for (let i = 0; i < 24 && !existsSync(join(home, "slept")); i += 1) await wait(500);
      expect(existsSync(join(home, "slept"))).toBe(true);
      expect(existsSync(join(home, "fired"))).toBe(false);
    } finally {
      stop();
    }
  }, 20000);

  it("stays awake when something starts during the warning", async () => {
    const home = fakeHome();
    const stop = runWatcher(home, 0, 4, "sleep", "vmc-busy-marker");
    const busy = spawn("sh", ["-c", "sleep 20; : vmc-busy-marker"], { detached: true, stdio: "ignore" });
    try {
      await wait(500);
      await wait(7000);
      expect(existsSync(join(home, "slept"))).toBe(false);
    } finally {
      stop();
      killGroup(busy.pid);
    }
  }, 20000);
});

describe("shutdown scripts and status", () => {
  it.each([["counting-down", true], ["watching", false]])("replacing a watcher that is %s calls Windows' shutdown off: %s", async (state, stopped) => {
    const home = fakeHome();
    const dir = join(home, ".vmc", "shutdown");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "watch.sh"), "sleep 30; :\n");
    const old = spawn("sh", [join(dir, "watch.sh")], { stdio: "ignore", detached: true });
    writeFileSync(join(dir, "pid"), String(old.pid));
    writeFileSync(join(dir, "state"), `state=${state}\naction=shutdown\n`);
    writeFileSync(join(home, "shutdown.exe"), `#!/bin/sh\necho "$@" > "${home}/called"\n`, { mode: 0o755 });
    const script = buildArmScript({ idleMinutes: 240, graceSeconds: 60 }).replaceAll("/mnt/c/Windows/System32/shutdown.exe", join(home, "shutdown.exe"));
    const output = execFileSync("sh", ["-s"], { input: script, encoding: "utf8", env: { ...process.env, HOME: home } });
    try {
      expect(parseShutdownStatus(output)).toMatchObject({ state: "watching", idleMinutes: 240 });
      expect(existsSync(join(home, "called"))).toBe(stopped);
    } finally {
      killGroup(old.pid);
      killGroup(Number(readFileSync(join(dir, "pid"), "utf8")));
    }
  }, 15000);

  it("doesn't take another program with the old number for the watcher", () => {
    const home = fakeHome();
    const dir = join(home, ".vmc", "shutdown");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "pid"), String(process.pid));
    writeFileSync(join(dir, "state"), "state=counting-down\naction=shutdown\nonce=1\n");
    const run = (script: string) => parseShutdownStatus(execFileSync("sh", ["-s"], { input: script.replaceAll("/mnt/c/Windows/System32/shutdown.exe", "true"), encoding: "utf8", env: { ...process.env, HOME: home } }));
    expect(run(STATUS_SCRIPT).state).toBe("off");
    expect(run(DISARM_SCRIPT).state).toBe("off");
  });

  describe("after a restart", () => {
    const setup = (state: string) => {
      const home = fakeHome();
      const dir = join(home, ".vmc", "shutdown");
      mkdirSync(dir, { recursive: true });
      // After a restart another program can have the old number.
      writeFileSync(join(dir, "pid"), String(process.pid));
      writeFileSync(join(dir, "state"), state);
      const run = (script: string) => parseShutdownStatus(execFileSync("sh", ["-s"], { input: script.replaceAll("/mnt/c/Windows/System32/shutdown.exe", "true"), encoding: "utf8", env: { ...process.env, HOME: home } }));
      return { run, pid: () => Number(readFileSync(join(dir, "pid"), "utf8")) };
    };

    it("sleeps when idle again, with the same numbers and only one watcher, until it's turned off", () => {
      const { run, pid } = setup("state=counting-down\nidle_since=1\nidle_min=240\ngrace=45\nends=2\naction=sleep\nonce=0\nwhy=\n");
      expect(run(STATUS_SCRIPT).state).toBe("off");
      expect(run(RESTORE_SCRIPT)).toMatchObject({ state: "watching", action: "sleep", idleMinutes: 240, graceSeconds: 45, once: false });
      const first = pid();
      try {
        expect(run(RESTORE_SCRIPT).state).toBe("watching");
        expect(pid()).toBe(first);
        expect(run(DISARM_SCRIPT).state).toBe("off");
        expect(run(RESTORE_SCRIPT).state).toBe("off");
      } finally {
        killGroup(first);
      }
    }, 15_000);

    it.each([
      ["an idle shutdown", "idle_min=240\ngrace=60\naction=shutdown\nonce=0\n"],
      ["a one-time sleep", "idle_min=240\ngrace=60\naction=sleep\nonce=1\n"],
      ["a state without its numbers", "idle_min=\ngrace=60\naction=sleep\nonce=0\n"],
    ])("leaves %s off", (_, state) => {
      expect(setup(state).run(RESTORE_SCRIPT).state).toBe("off");
    });
  });

  it("embeds the watcher and the numbers in the arm script", () => {
    const script = buildArmScript({ idleMinutes: 15, graceSeconds: 120 });
    expect(script).toContain("<<'VMC_WATCHER'");
    expect(script).toContain('watch.sh" 15 120 shutdown');
    expect(buildArmScript({ idleMinutes: 15, graceSeconds: 120, action: "sleep" })).toContain('watch.sh" 15 120 sleep >');
    expect(buildArmScript({ idleMinutes: 10, graceSeconds: 60, once: true })).toContain('watch.sh" 10 60 shutdown once >');
    expect(script).toContain("@@ALIVE");
  });

  it("rejects numbers that are not finite", () => {
    expect(() => buildArmScript({ idleMinutes: Number.NaN, graceSeconds: 120 })).toThrow();
  });

  it("reads off, watching and counting-down states", () => {
    expect(parseShutdownStatus("@@NOW 1000\n@@ALIVE 0\n").state).toBe("off");
    const watching = parseShutdownStatus("@@NOW 1000\n@@ALIVE 1\nstate=watching\nidle_since=400\nidle_min=15\ngrace=120\nends=0\n");
    expect(watching).toMatchObject({ action: "shutdown", state: "watching", idleMinutes: 15, graceSeconds: 120, idleForMinutes: 10, secondsLeft: null });
    const counting = parseShutdownStatus("@@NOW 1000\n@@ALIVE 1\nstate=counting-down\nidle_since=100\nidle_min=15\ngrace=120\nends=1090\n");
    expect(counting).toMatchObject({ state: "counting-down", secondsLeft: 90, once: false, waitsFor: null });
    expect(parseShutdownStatus("@@NOW 1000\n@@ALIVE 1\nstate=watching\nidle_since=0\nonce=1\nwhy=build\n")).toMatchObject({ once: true, waitsFor: "build" });
  });

  it("reports the sleep action from the state file", () => {
    expect(parseShutdownStatus("@@NOW 1000\n@@ALIVE 1\nstate=watching\nidle_since=0\nidle_min=15\ngrace=60\nends=0\naction=sleep\n").action).toBe("sleep");
    expect(parseShutdownStatus("@@NOW 1\n@@ALIVE 0\n").action).toBeNull();
  });

  it("treats a busy watcher as zero idle minutes", () => {
    const busy = parseShutdownStatus("@@NOW 1000\n@@ALIVE 1\nstate=watching\nidle_since=0\nidle_min=15\ngrace=120\nends=0\n");
    expect(busy.idleForMinutes).toBe(0);
  });
});
