import { homedir, hostname } from "node:os";
import { basename } from "node:path";
import type { PhonePowerResult, PhoneStatus } from "@vmc/shared/phone";
import type { PowerAction } from "@vmc/shared";
import { DEV_PREVIEW_SCRIPT, parseDevPreviewList } from "../../desktop/src/main/services/devPreviewDiscovery";
import { HOST_SLEEP_SCRIPT, parseHostSleep } from "../../desktop/src/main/services/hostSleep";
import { BUSY_SCRIPT, parseBusy } from "../../desktop/src/main/services/pcMode";
import { launchScript } from "../../desktop/src/main/services/power";
import { DISARM_SCRIPT, parseShutdownStatus, STATUS_SCRIPT } from "../../desktop/src/main/services/shutdown";
import { runLocal } from "../../desktop/src/main/services/ssh";
import { HEALTH_SCRIPT, parseHealth } from "../../desktop/src/main/services/vmSnapshot";
import { recentAgents } from "./agents";
import { placeOfPhone } from "./place";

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
  return list?.map(({ cwd, gitRef, port }) => ({ name: basename(cwd), port, ref: gitRef.kind === "branch" ? gitRef.name : gitRef.kind === "detached" ? gitRef.commit.slice(0, 8) : null })) ?? null;
});

function idleOf(output: string): PhoneStatus["idle"] {
  const { state, action, idleMinutes, secondsLeft } = parseShutdownStatus(output);
  return { state, action, idleMinutes, secondsLeft };
}

export interface Pc {
  /** `from` is the address of the phone that asked. */
  status(from?: string): Promise<PhoneStatus>;
  power(action: PowerAction, force: boolean): Promise<PhonePowerResult>;
  /** Turns the idle watcher off and stops a shutdown that is counting down. */
  stayOn(): Promise<PhoneStatus["idle"]>;
}

export const realPc: Pc = {
  async status(from) {
    const [quick, agents, running, phone] = await Promise.all([sh(`${HEALTH_SCRIPT}${STATUS_SCRIPT}${HOST_SLEEP_SCRIPT}`, 10_000), recentAgents(homedir()), projects(), placeOfPhone(from)]);
    const health = parseHealth(quick.stdout.split("\n"));
    return {
      version: 1,
      name: hostname(),
      health: health && { cpu: health.cpu, memUsedGb: health.memUsedGb, memTotalGb: health.memTotalGb, diskUsedGb: health.diskUsedGb, diskTotalGb: health.diskTotalGb, uptimeSeconds: health.uptimeSeconds },
      agents,
      scanning: running.scanning,
      projects: running.value,
      sleep: parseHostSleep(quick.stdout)?.status ?? null,
      idle: idleOf(quick.stdout),
      phone,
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
  async stayOn() {
    return idleOf((await sh(DISARM_SCRIPT, 20_000)).stdout);
  },
};
