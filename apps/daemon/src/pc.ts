import { homedir, hostname } from "node:os";
import { basename } from "node:path";
import type { PhoneIdle, PhoneLights, PhonePowerResult, PhoneSpace, PhoneSpaceClean, PhoneStatus } from "@vmc/shared/phone";
import type { PowerAction } from "@vmc/shared";
import type { RgbAction } from "@vmc/shared/rgb";
import { DEV_PREVIEW_SCRIPT, parseDevPreviewList } from "../../desktop/src/main/services/devPreviewDiscovery";
import { HOST_SLEEP_SCRIPT, parseHostSleep } from "../../desktop/src/main/services/hostSleep";
import { BUSY_SCRIPT, parseBusy } from "../../desktop/src/main/services/pcMode";
import { CANCEL_SCRIPT, launchScript } from "../../desktop/src/main/services/power";
import { buildArmScript, DISARM_SCRIPT, parseShutdownStatus, RESTORE_SCRIPT, STATUS_SCRIPT } from "../../desktop/src/main/services/shutdown";
import { cleanSpace, scanSpace } from "../../desktop/src/main/services/space";
import { runLocal } from "../../desktop/src/main/services/ssh";
import { HEALTH_SCRIPT, parseHealth } from "../../desktop/src/main/services/vmSnapshot";
import { recentAgents, waitingAsks } from "./agents";
import { iconOf } from "./icons";
import { createLights } from "./lights";
import { placeOfPhone } from "./place";
import { repoOf } from "./repo";
import { createSpace } from "./space";

/** The same scripts the Mac runs over SSH, run here. */
const sh = (script: string, timeout: number) => runLocal("/bin/sh", ["-s"], { input: script, timeout, maxOutputBytes: 200_000 });

const SCAN_EVERY_MS = 20_000;

/** Looking for projects can take many seconds, so a request gets the last finished scan and starts the next one. */
export function createScanner<T>(load: () => Promise<T | null>, everyMs = SCAN_EVERY_MS) {
  let last: { at: number; value: T | null } | null = null;
  let running: Promise<void> | null = null;
  return async (waitMs = 2_000): Promise<{ scanning: boolean; value: T | null }> => {
    if (running === null && (last === null || Date.now() - last.at > everyMs)) {
      running = load().catch(() => null).then((value) => {
        last = { at: Date.now(), value };
        running = null;
      });
    }
    if (last === null && running !== null) await Promise.race([running, new Promise((resolve) => setTimeout(resolve, waitMs))]);
    return { scanning: last === null, value: last?.value ?? null };
  };
}

const projects = createScanner(async () => {
  const result = await sh(DEV_PREVIEW_SCRIPT, 32_000);
  const list = result.code === 0 ? parseDevPreviewList(result.stdout) : null;
  return list && Promise.all(list.map(async ({ cwd, gitRef, port }) => {
    const repo = await repoOf(cwd);
    return { name: basename(cwd), port, ref: gitRef.kind === "branch" ? gitRef.name : gitRef.kind === "detached" ? gitRef.commit.slice(0, 8) : null, repo: repo?.name ?? null, icon: repo && await iconOf(repo) };
  }));
});

const lights = createLights(async (script) => (await sh(script, 15_000)).stdout);
/** Quick: without the size of whole projects, which the phone doesn't show. */
const space = createSpace({ scan: () => scanSpace(null, true), clean: cleanSpace });
/** The warning Windows shows before an idle shutdown. */
const GRACE_SECONDS = 60;

function idleOf(output: string): PhoneStatus["idle"] {
  const { state, action, idleMinutes, secondsLeft, once, waitsFor, idleForMinutes } = parseShutdownStatus(output);
  return { state, action, idleMinutes, secondsLeft, once, waitsFor, idleForMinutes };
}

/** Silence isn't "off": without an answer, or with the wrong one, the phone has to hear that it didn't work. */
export async function changeIdle(script: string, armed: boolean, run = sh): Promise<PhoneStatus["idle"]> {
  const { stdout } = await run(script, 20_000);
  const idle = idleOf(stdout);
  if (!/^@@ALIVE [01]/m.test(stdout) || (idle.state !== "off") !== armed) throw new Error("The idle watcher didn't change");
  return idle;
}

/** For when this server starts, which is also when the PC does. */
export const restoreIdle = async () => idleOf((await sh(RESTORE_SCRIPT, 20_000)).stdout);

export interface Pc {
  /** `from` is the address of the phone that asked. */
  status(from?: string): Promise<PhoneStatus>;
  power(action: PowerAction, force: boolean): Promise<PhonePowerResult>;
  /** Stops a shutdown or restart asked for with `power`. The idle watcher stays as it is. */
  cancel(): Promise<{ cancelled: boolean }>;
  /** Turns the idle watcher off and stops a shutdown that is counting down. */
  stayOn(): Promise<PhoneStatus["idle"]>;
  /** Sleeps or shuts down by itself once WSL has been idle that long. */
  whenIdle(input: PhoneIdle): Promise<PhoneStatus["idle"]>;
  /** Without an action it only looks. */
  lights(action?: RgbAction): Promise<PhoneLights>;
  space: { read(): PhoneSpace; scan(): PhoneSpace; clean(input: PhoneSpaceClean): PhoneSpace | null };
}

export const realPc: Pc = {
  async status(from) {
    const [quick, agents, asks, running, phone] = await Promise.all([sh(`${HEALTH_SCRIPT}${STATUS_SCRIPT}${HOST_SLEEP_SCRIPT}`, 10_000), recentAgents(homedir()), waitingAsks(homedir()), projects(), placeOfPhone(from)]);
    const health = parseHealth(quick.stdout.split("\n"));
    return {
      version: 1,
      name: hostname(),
      health: health && { cpu: health.cpu, memUsedGb: health.memUsedGb, memTotalGb: health.memTotalGb, diskUsedGb: health.diskUsedGb, diskTotalGb: health.diskTotalGb, uptimeSeconds: health.uptimeSeconds },
      agents,
      asks,
      scanning: running.scanning,
      projects: running.value,
      sleep: parseHostSleep(quick.stdout)?.status ?? null,
      idle: idleOf(quick.stdout),
      phone,
      can: ["idle", "lights", "space", "cancel", "finish"],
    };
  },
  async power(action, force) {
    const check = await sh(BUSY_SCRIPT, 20_000);
    if (!check.stdout.includes("@@DONE")) return { ok: false, busy: false, reason: null, error: "Couldn't check what the PC is doing." };
    const reasons = parseBusy(check.stdout);
    if (reasons.length > 0 && !force) return { ok: false, busy: true, reason: reasons.join(", "), error: null };
    const started = (await sh(launchScript(action), 20_000)).stdout.includes("@@STARTED");
    return { ok: started, busy: false, reason: null, error: started ? null : "The PC didn't confirm it started." };
  },
  async cancel() {
    const { stdout } = await sh(CANCEL_SCRIPT, 15_000);
    if (!/^@@(CANCELLED|NOTHING)$/m.test(stdout)) throw new Error("No answer from the cancel script");
    return { cancelled: stdout.includes("@@CANCELLED") };
  },
  stayOn: () => changeIdle(DISARM_SCRIPT, false),
  whenIdle: ({ action, idleMinutes, once }) => changeIdle(buildArmScript({ action, idleMinutes, once, graceSeconds: GRACE_SECONDS }), true),
  lights,
  space,
};
