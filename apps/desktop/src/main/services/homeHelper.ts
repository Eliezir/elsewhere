import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { app, clipboard, powerMonitor, powerSaveBlocker } from "electron";
import { isTailscaleHost, type HelperControl, type HelperStatus } from "@vmc/shared";
import { helperLink } from "@vmc/shared/helper";
import { createHelperServer, type HelperConfig } from "./helperServer";
import { readPrivate, writePrivate } from "./privateFile";
import { qrCode } from "./qrCode";
import { getTailscaleStatus } from "./tailscale";
import { ownsMac, sendPacket } from "./wake";

const file = () => join(app.getPath("userData"), "home-helper.json");

const server = createHelperServer({
  async address() {
    const { state, selfIp } = await getTailscaleStatus();
    return state === "connected" && selfIp !== null && isTailscaleHost(selfIp) ? selfIp : null;
  },
  has: (address) => Object.values(networkInterfaces()).some((entries) => entries?.some((entry) => entry.address === address)),
  wake: sendPacket,
});

/** Kept while it's off, so turning it on again doesn't unpair anyone. */
let saved: HelperConfig | null = null;
let awake: number | null = null;

/** A helper that fell asleep can't wake anything. On battery the computer may still sleep. */
function keepAwake(): void {
  const wanted = server.status().on && !powerMonitor.isOnBatteryPower();
  if (wanted && awake === null) awake = powerSaveBlocker.start("prevent-app-suspension");
  else if (!wanted && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
  }
}

async function turnOn(next: HelperConfig): Promise<void> {
  writePrivate(file(), { version: 1, on: true, ...next });
  saved = next;
  await server.start(next);
  keepAwake();
}

export async function startHomeHelper(): Promise<void> {
  powerMonitor.on("on-ac", keepAwake);
  powerMonitor.on("on-battery", keepAwake);
  powerMonitor.on("resume", () => { if (server.status().on) void server.sync(); });
  const read = readPrivate(file()) as ({ version?: unknown; on?: unknown } & Partial<HelperConfig>) | null;
  if (read?.version !== 1 || typeof read.token !== "string" || typeof read.mac !== "string" || typeof read.name !== "string") return;
  saved = { token: read.token, mac: read.mac, name: read.name };
  if (read.on !== true) return;
  await server.start(saved);
  keepAwake();
}

export function stopHomeHelper(): void {
  server.stop();
  keepAwake();
}

export function helperStatus(): HelperStatus {
  const { on, address, problem } = server.status();
  return { state: !on ? "off" : address ? "on" : "waiting", mac: saved?.mac ?? null, name: saved?.name ?? null, problem };
}

const newToken = () => randomBytes(32).toString("base64url");

export async function controlHelper(input: HelperControl): Promise<HelperStatus> {
  if (input.action === "on") {
    if (ownsMac(input.mac, networkInterfaces())) return { ...helperStatus(), problem: "That's this computer's own address. The helper has to be another computer than the one it wakes." };
    try {
      await turnOn({ token: saved?.token ?? newToken(), mac: input.mac, name: input.name });
      await server.tryOnce();
    } catch {
      return { ...helperStatus(), problem: "Couldn't save it on this computer." };
    }
    return helperStatus();
  }
  if (!saved) return helperStatus();
  if (input.action === "off") {
    writePrivate(file(), { version: 1, on: false, ...saved });
    stopHomeHelper();
    return helperStatus();
  }
  if (input.action === "new-code") await turnOn({ ...saved, token: newToken() });
  const { address, port } = server.status();
  if (!address) return helperStatus();
  const link = helperLink({ host: address, port, token: saved.token });
  if (input.action === "copy") {
    clipboard.writeText(link);
    return helperStatus();
  }
  return { ...helperStatus(), code: await qrCode(link) };
}
