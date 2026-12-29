import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { createKeyPublisher, LIGHTS_KEY_FILE, parsePhoneLights, phoneLightsScript, saveKeyScript } from "./rgbPhoneKey";

const KEY = "k".repeat(43);

it.skipIf(process.platform === "win32")("saves the key so only its user can read it, and stays quiet without one", () => {
  const home = mkdtempSync(join(tmpdir(), "lights it's-"));
  const run = (input: string) => spawnSync("/bin/sh", ["-s"], { input, encoding: "utf8", env: { HOME: home, PATH: "/usr/bin:/bin" } }).stdout;
  try {
    expect(parsePhoneLights(run(phoneLightsScript("status")))).toEqual({ code: "none" });
    expect(run(saveKeyScript(KEY))).toBe("@@SAVED\n");
    expect(readFileSync(join(home, LIGHTS_KEY_FILE), "utf8").trim()).toBe(KEY);
    expect(statSync(join(home, LIGHTS_KEY_FILE)).mode & 0o077).toBe(0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("waits for WSL to run, never starts it, and saves the key once", async () => {
  let up = false;
  const shell = vi.fn(async () => "@@SAVED\n");
  const publish = createKeyPublisher({ running: async () => up, shell });
  expect(await publish(KEY)).toBe(false);
  expect(shell).not.toHaveBeenCalled();
  up = true;
  expect(await publish("$(reboot)")).toBe(false);
  expect(await publish(KEY)).toBe(true);
  expect(await publish(KEY)).toBe(true);
  expect(shell).toHaveBeenCalledOnce();
  const failing = createKeyPublisher({ running: async () => { throw new Error("no wsl"); }, shell });
  expect(await failing(KEY)).toBe(false);
});

it("only trusts a complete answer", () => {
  expect(parsePhoneLights('{"setUp":true,"work":true,"last":"purple"}\r\n@@LIGHTS 200\r\n')).toEqual({ code: 200, lights: { setUp: true, work: true, last: null } });
  for (const output of ["", "{}\n@@LIGHTS 200", "<html>\n@@LIGHTS 200", "{}\n@@LIGHTS 500"]) expect(parsePhoneLights(output)).toEqual({ code: "failed" });
});
