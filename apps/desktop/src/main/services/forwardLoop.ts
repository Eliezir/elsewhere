import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ForwardConfigSchema, WakeInputSchema, type ForwardConfig, type LinkStatus } from "@vmc/shared";
import { setForwardTarget, stopStaleForwards } from "./forwards";
import { createHostSleepTracker } from "./hostSleep";
import { getLinkStatus, setLinkStatus } from "./link";
import { notifier } from "./notifications";
import { getTailscaleStatus } from "./tailscale";
import { getVmPorts } from "./vmPorts";

const POLL_MS = 6000;

let config: ForwardConfig = { target: null, autoForward: true };
let revision = 0;
let running: { revision: number; promise: Promise<void> } | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let initializing: Promise<void> | null = null;
let saves = Promise.resolve();
let configChanges = 0;
let verifiedSsh = false;
const hostSleep = createHostSleepTracker();
const profileListeners = new Set<() => void>();

function configFile(): string {
  return join(process.env.VMC_HOME ?? join(homedir(), ".vm-companion"), "forward-config.json");
}

export function getForwardConfig(): ForwardConfig {
  return config;
}

/** Includes profile kind/credentials changes even if the visible SSH link state is unchanged. */
export function onForwardProfileChange(listener: () => void): () => void {
  profileListeners.add(listener);
  return () => { profileListeners.delete(listener); };
}

/** The last sleep report from the Windows app on the selected PC. */
export const getHostSleep = () => hostSleep.current();
/** This Mac asked the selected PC to sleep. */
export const noteSleepRequest = () => hostSleep.requested(Date.now());

export function getForwardRevision(): number {
  return revision;
}

export function canWakeCurrentHost(mac: string): boolean {
  const normalized = (value: string) => value.replace(/[:-]/g, "").toLowerCase();
  return canWake(getLinkStatus()) && config.mac !== undefined && WakeInputSchema.safeParse({ mac }).success &&
    normalized(config.mac) === normalized(mac);
}

function canWake(link: LinkStatus): boolean {
  return !forcedLink() && config.kind === "pc" && config.target !== null && verifiedSsh &&
    link.state === "offline" && WakeInputSchema.safeParse({ mac: config.mac }).success;
}

function selectedLink(link: LinkStatus): LinkStatus {
  return { ...link, target: config.target, profileId: config.profileId, canWake: canWake(link) };
}

function applyConfig(next: ForwardConfig): void {
  const hostChanged = config.profileId !== next.profileId || config.kind !== next.kind ||
    config.target?.host !== next.target?.host || config.target?.user !== next.target?.user;
  const macChanged = config.mac !== next.mac;
  const changed = hostChanged || macChanged || config.autoForward !== next.autoForward;
  config = next;
  if (!changed) return;
  revision += 1;
  if (hostChanged || macChanged) verifiedSsh = false;
  if (hostChanged) {
    hostSleep.clear();
    setForwardTarget(next.target);
    notifier.resetLink();
    for (const listener of profileListeners) listener();
  }
  if (hostChanged || macChanged) {
    setLinkStatus(selectedLink({ state: "unknown", approvalUrl: null, message: null }));
  }
  if (timer !== null) void tick();
}

export async function setForwardConfig(next: ForwardConfig): Promise<void> {
  const change = ++configChanges;
  applyConfig(next);
  const file = configFile();
  saves = saves.then(async () => {
    if (change !== configChanges) return;
    await mkdir(join(file, ".."), { recursive: true });
    if (change === configChanges) await writeFile(file, `${JSON.stringify(next)}\n`);
  }).catch(() => undefined);
  await saves;
}

async function loadConfig(): Promise<void> {
  const change = configChanges;
  const captured = revision;
  if (change !== 0) return;
  const text = await readFile(configFile(), "utf8").catch(() => null);
  if (text === null || change !== configChanges || captured !== revision) return;
  const parsed = ForwardConfigSchema.safeParse(JSON.parse(text));
  if (parsed.success) applyConfig(parsed.data);
}

export function linkFromPorts(result: { reachable: boolean; error: string | null; approvalUrl: string | null }): LinkStatus {
  if (result.reachable) return { state: "ok", approvalUrl: null, message: null };
  if (result.approvalUrl) return { state: "approval", approvalUrl: result.approvalUrl, message: result.error };
  return { state: "offline", approvalUrl: null, message: result.error };
}

function forcedLink(): LinkStatus | null {
  const forced = process.env.VMC_DEBUG_LINK;
  if (forced === "approval") return { state: "approval", approvalUrl: "https://login.tailscale.com/a/example", message: "Tailscale SSH needs your approval before it lets this Mac in." };
  if (forced === "asleep") return { state: "offline", approvalUrl: null, message: null, sleep: { state: "asleep", at: new Date().setHours(9, 40, 0, 0) } };
  if (forced === "offline") return { state: "offline", approvalUrl: null, message: "Can't reach the VM. Is Tailscale connected?" };
  return null;
}

async function tick(): Promise<void> {
  if (initializing !== null) return;
  const forced = forcedLink();
  if (forced) {
    setLinkStatus(selectedLink(forced));
    return;
  }
  if (config.target === null) {
    setLinkStatus(selectedLink({ state: "unknown", approvalUrl: null, message: null }));
    return;
  }
  const captured = revision;
  if (running?.revision === captured) return running.promise;
  const promise = checkPorts(config.target, config.autoForward, captured);
  running = { revision: captured, promise };
  await promise;
  if (running?.promise === promise) running = null;
}

async function peerOffline(host: string): Promise<boolean> {
  const status = await getTailscaleStatus(host);
  return status.state === "connected" && status.vm?.online === false;
}

async function checkPorts(target: NonNullable<ForwardConfig["target"]>, autoForward: boolean, captured: number): Promise<void> {
  const isCurrent = () => captured === revision;
  try {
    const result = await getVmPorts(target, autoForward, isCurrent);
    if (!isCurrent()) return;
    if (result.reachable) verifiedSsh = true;
    else if (/host key|identification has changed|permission denied|refused the SSH login/i.test(result.error ?? "")) verifiedSsh = false;
    const answer = linkFromPorts(result);
    const sleep = answer.state === "ok"
      ? hostSleep.answered(result.sleep ?? null, Date.now())
      : answer.state === "offline" ? await hostSleep.silent(Date.now(), () => peerOffline(target.host)) : null;
    if (!isCurrent()) return;
    const link = selectedLink({ ...answer, sleep });
    setLinkStatus(link);
    const name = config.name ?? "The host";
    notifier.handleLink(link, name);
    notifier.handlePorts(result.ports, name);
  } catch {
    if (!isCurrent()) return;
    verifiedSsh = false;
    setLinkStatus(selectedLink({ state: "offline", approvalUrl: null, message: "Could not check this host." }));
  }
}

export async function refreshLink(): Promise<LinkStatus> {
  await tick();
  return getLinkStatus();
}

export function startForwardLoop(): void {
  if (timer !== null) return;
  const startup = stopStaleForwards().catch(() => undefined).then(() => {
    if (initializing === startup) return loadConfig();
  }).catch(() => undefined);
  initializing = startup;
  void startup.then(() => {
    if (initializing !== startup) return;
    initializing = null;
    return tick();
  });
  timer = setInterval(() => void tick(), POLL_MS);
}

export function stopForwardLoop(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
  initializing = null;
  revision += 1;
  verifiedSsh = false;
}
