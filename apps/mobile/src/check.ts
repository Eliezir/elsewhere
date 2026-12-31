import { FINISH_MINUTES, isTailscaleHost, type PhoneLights, type PhonePair, type PhonePowerResult, type PhoneStatus } from "@vmc/shared/phone";
import { cancelPower, getStatus, lights, PcError, power, stayOn, whenIdle } from "./api";
import { ownAddress, readNet } from "./net";
import { hiddenStore, memoryStore, pairStore, wakeWays } from "./pair";
import { remember, stateOf, type Action, type Memory, type Net, type Part, type Reply, type State } from "./state";
import { wakeWithHelper } from "@vmc/shared/helper";
import { triggerWake } from "@vmc/shared/voice-monkey";
import { anyOf } from "./anyOf";
import { LIGHTS } from "./words";

export interface Checked { state: State; memory: Memory; net: Net; status: PhoneStatus | null; problem: string | null; at: number }

/** While the PC is going, silence is the answer, so it doesn't wait long for one. */
const LEAVING_TIMEOUT_MS = 3_000;

type Listener = (checked: Checked) => Promise<void>;
let show: Listener = async () => {};
/** The widget and the notification follow every check, wherever it came from. A check in the background waits for them, or Android could stop the app first. */
export const followChecks = (listener: Listener) => { show = listener; };

let running: Promise<Checked | null> | null = null;

/** Asks the PC and works out what its answer, or its silence, means. Null when no PC is paired. */
export function check(timeout?: number): Promise<Checked | null> {
  return (running ??= ask(timeout).finally(() => { running = null; }));
}

async function ask(timeout?: number): Promise<Checked | null> {
  const pair = await pairStore.load();
  if (!pair) return null;
  const { sent, address: known } = await memoryStore.load();
  const reply = await getStatus(pair, timeout ?? (sent && !sent.gone ? LEAVING_TIMEOUT_MS : undefined)).then((status): Reply => ({ ok: true, status }), (error: unknown): Reply => (
    error instanceof PcError ? { ok: false, kind: error.kind, message: error.message } : { ok: false, kind: "failed", message: "Something went wrong in the app." }));
  const net = reply.ok ? { internet: true, tailscale: true, mobile: false } : await readNet(known);
  // The PC only answers over Tailscale, so right now this is the phone's address there.
  const address = reply.ok ? await ownAddress() : "";
  const at = Date.now();
  // Forgotten while the PC was answering.
  if ((await pairStore.load()) !== pair) return null;
  const memory = await memoryStore.update((current) => {
    const next = remember(current, reply, at);
    const learned = { address: isTailscaleHost(address) ? address : next.address, toldOff: next.toldOff && !net.tailscale };
    return learned.address === next.address && learned.toldOff === next.toldOff ? next : { ...next, ...learned };
  });
  const checked: Checked = { state: stateOf(memory, reply, net, at), memory, net, status: reply.ok ? reply.status : null, problem: reply.ok ? null : reply.message, at };
  await show(checked).catch(() => {});
  return checked;
}

/** Keeps asking for a while: after a wake, or right after an action. */
export async function checkUntil(done: (checked: Checked) => boolean, ms: number): Promise<Checked | null> {
  const end = Date.now() + ms;
  for (;;) {
    const checked = await check(4_000);
    if (!checked || done(checked) || Date.now() + 3_000 > end) return checked;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

async function paired(): Promise<PhonePair> {
  const pair = await pairStore.load();
  if (!pair) throw new PcError("unpaired", "Pair your PC first.");
  return pair;
}

/** Sets the PC to shut down one time, once everything finishes, or takes that back. */
export async function shutDownWhenFinished(on: boolean): Promise<Checked | null> {
  const pair = await paired();
  await (on ? whenIdle(pair, { action: "shutdown", idleMinutes: FINISH_MINUTES, once: true }) : stayOn(pair));
  // A check that was already running may have read the old choice, so the one after it counts.
  await check();
  return check();
}

/** Without an action it only looks. Remembers whether they can be switched, for the widget and the notification. */
export async function readLights(action?: "off" | "restore"): Promise<PhoneLights> {
  const now = await lights(await paired(), action);
  const ready = now.state === "ready" && !(await hiddenStore.load()).includes("lights");
  if ((await memoryStore.load()).lights !== ready) await memoryStore.update((memory) => ({ ...memory, lights: ready }));
  return now;
}

/** Shows or hides a part of the app. Hidden lights also leave the notification and the widget; the home screen brings them back. */
export async function showPart(part: Part, shown: boolean): Promise<void> {
  await hiddenStore.update((hidden) => [...hidden.filter((other) => other !== part), ...(shown ? [] : [part])]);
  if (part !== "lights" || shown) return;
  await memoryStore.update((memory) => ({ ...memory, lights: false }));
  await check();
}

/** Off when they're on, or when nobody knows. */
export const otherLights = ({ last }: PhoneLights): "off" | "restore" => (last === "off" ? "restore" : "off");

/** From the widget and the notification, which don't know how the lights are. */
export async function switchLights(): Promise<void> {
  const now = await readLights();
  const after = now.state === "ready" ? await readLights(otherLights(now)) : now;
  if (after.state !== "ready") throw new Error(`${LIGHTS[after.state]}.`);
}

export async function sendPower(action: Action, force: boolean): Promise<PhonePowerResult> {
  const pair = await paired();
  const result = await power(pair, { action, force });
  if (result.ok) await memoryStore.update((memory) => ({ ...memory, sent: { action, at: Date.now() }, stayed: null, wakeAt: null }));
  return result;
}

/** Keeps the PC on after all. */
export async function keepOn(): Promise<void> {
  const pair = await paired();
  if (!(await cancelPower(pair))) throw new PcError("failed", "It was too late to stop it.");
  await memoryStore.update((memory) => ({ ...memory, sent: null }));
}

export async function wakePc(): Promise<void> {
  const { alexa, helper } = await wakeWays();
  if (!alexa && !helper) throw new Error("Set up a home helper or Alexa first.");
  // Both at once: this phone can't tell which one is reachable, and waking twice does no harm.
  await anyOf([...(helper ? [wakeWithHelper(helper)] : []), ...(alexa ? [triggerWake(alexa)] : [])]);
  await memoryStore.update((memory) => ({ ...memory, wakeAt: Date.now() }));
}
