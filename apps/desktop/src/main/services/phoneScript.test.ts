import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { parsePhone, phoneScript } from "./phoneScript";

// The real script, with a throwaway home and stand-ins for systemctl and tailscale.
let home = "";
const tool = (name: string, body: string) => {
  writeFileSync(join(home, "bin", name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(home, "bin", name), 0o755);
};
const SERVER = "const text = `a $HOME \\\\ 'quoted'`;\nif (process.argv[2] === 'pair') console.log('elsewhere://pair?x');\n";
const run = (action: Parameters<typeof phoneScript>[0], server = SERVER) => {
  const result = spawnSync("/bin/sh", ["-s"], { input: phoneScript(action, server), encoding: "utf8", env: { HOME: home, PATH: `${join(home, "bin")}:/usr/bin:/bin` } });
  return parsePhone(result.stdout);
};

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "phone it's-"));
  mkdirSync(join(home, "bin"));
  mkdirSync(join(home, ".nvm/versions/node/v22.0.0/bin"), { recursive: true });
  execFileSync("ln", ["-s", process.execPath, join(home, ".nvm/versions/node/v22.0.0/bin/node")]);
  tool("tailscale", "echo 100.101.102.103");
  tool("sleep", "exit 0");
  tool("loginctl", "echo yes");
  tool("systemctl", `echo "$*" >> "$HOME/calls"
case "$*" in *restart*) touch "$HOME/active";; *disable*) rm -f "$HOME/active";; *is-active*) [ -f "$HOME/active" ];; esac`);
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

it("turns on, shows a code, and leaves nothing running after turning off", () => {
  const server = join(home, ".vmc/phone/server.mjs");
  const unit = join(home, ".config/systemd/user/elsewhere-phone.service");
  expect(run("status")).toEqual({ state: "off", outdated: false, link: null });
  expect(run("code")).toEqual({ state: "failed", message: "Turn phone access on first." });
  expect(run("on")).toEqual({ state: "on", outdated: false, link: null });
  expect(readFileSync(server, "utf8")).toBe(SERVER);
  expect(statSync(server).mode & 0o077).toBe(0);
  // A Node.js installed for the whole computer wins over the one in the stand-in home.
  const node = [`${home}/.nvm/versions/node/v22.0.0/bin/node`, "/usr/local/bin/node", "/usr/bin/node"];
  expect(node.map((path) => `ExecStart="${path}" "${server}"`)).toContain(/^ExecStart=.*$/m.exec(readFileSync(unit, "utf8"))?.[0]);
  expect(run("code")).toEqual({ state: "on", outdated: false, link: "elsewhere://pair?x" });
  expect(run("unpair")).toEqual({ state: "on", outdated: false, link: null });
  rmSync(join(home, "active"));
  expect(run("status")).toEqual({ state: "stopped", outdated: false, link: null });
  expect(run("off")).toEqual({ state: "off", outdated: false, link: null });
  expect(existsSync(server) || existsSync(unit)).toBe(false);
});

it("changes nothing when Tailscale or systemd is missing", () => {
  tool("tailscale", "exit 1");
  expect(run("on")).toEqual({ state: "failed", message: "Tailscale isn't connected in WSL." });
  tool("tailscale", "echo 100.101.102.103");
  tool("systemctl", "exit 1");
  expect(run("on")).toMatchObject({ state: "failed", message: expect.stringContaining("systemd") });
  expect(existsSync(join(home, ".vmc"))).toBe(false);
});

it("says so when it can't stop the server, and keeps it listed", () => {
  run("on");
  tool("systemctl", 'case "$*" in *disable*) exit 1;; esac');
  expect(run("off")).toMatchObject({ state: "failed", message: expect.stringContaining("may still reach the PC") });
  expect(run("status")).toMatchObject({ state: "on" });
});

it("notices a server from another version and updates it", () => {
  run("on", "// older");
  expect(run("status")).toMatchObject({ state: "on", outdated: true });
  expect(run("on")).toMatchObject({ state: "on", outdated: false });
  expect(run("status")).toMatchObject({ state: "on", outdated: false });
});

it("needs WSL to keep the server after the last session closes", () => {
  tool("loginctl", 'case "$*" in *show-user*) echo no;; *) exit 1;; esac');
  expect(run("on")).toMatchObject({ state: "failed", message: expect.stringContaining("enable-linger") });
  tool("loginctl", 'case "$*" in *show-user*) echo no;; esac');
  expect(run("on")).toMatchObject({ state: "on" });
});
