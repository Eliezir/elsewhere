import { pairLink, parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { firstLook, LookSchema, type Look } from "@vmc/shared/theme";
import { EMPTY, hiddenFrom, type Memory, type Notify, type Part } from "./state";
import { createStore } from "./store";
import { helperLink, parseHelperLink, type HelperPair } from "@vmc/shared/helper";
import type { WakeKey } from "@vmc/shared/voice-monkey";

export const pairStore = createStore<PhonePair | null>("elsewhere.pair", null, parsePairLink, (pair) => (pair ? pairLink(pair) : ""));
export const memoryStore = createStore<Memory>("elsewhere.memory", EMPTY, (text) => ({ ...EMPTY, ...(JSON.parse(text) as Partial<Memory>) }));
export const notifyStore = createStore<Notify>("elsewhere.notify", "away", (text) => (text === "always" || text === "never" ? text : "away"), String);
/** What someone doesn't want to see on this phone. */
export const hiddenStore = createStore<Part[]>("elsewhere.hidden", [], hiddenFrom);
/** The first choices were already made on this phone. */
export const welcomedStore = createStore<boolean>("elsewhere.welcomed", false, (text) => text === "true", String);
/** The newest app version someone chose not to hear about again. */
export const skippedStore = createStore<string>("elsewhere.skipped", "", String, String);
/** Whether opening the app turns Tailscale on. */
export const autoTailscaleStore = createStore<boolean>("elsewhere.auto-tailscale", true, (text) => text !== "false", String);
/** Light or dark, and the colours. Null until `settleLook`. */
export const lookStore = createStore<Look | null>("elsewhere.look", null, (text) => LookSchema.parse(JSON.parse(text)));
export const wakeStore = createStore<WakeKey | null>("elsewhere.wake", null, (text) => JSON.parse(text) as WakeKey);
/** A computer at home that wakes the PC. */
export const helperStore = createStore<HelperPair | null>("elsewhere.helper", null, parseHelperLink, (helper) => (helper ? helperLink(helper) : ""));

/** Whether this phone has any way to wake the PC. */
export function useCanWake(): boolean {
  const alexa = wakeStore.use();
  const helper = helperStore.use();
  return Boolean(alexa) || Boolean(helper);
}
/** What can wake the PC. The home helper is only reached over Tailscale. */
export async function wakeWays(): Promise<{ alexa: WakeKey | null; helper: HelperPair | null }> {
  const [alexa, helper] = await Promise.all([wakeStore.load(), helperStore.load()]);
  return { alexa, helper };
}

/** Decided once, the first time the app opens with themes. */
export async function settleLook(): Promise<void> {
  const pair = await pairStore.load();
  await lookStore.update((look) => look ?? firstLook(pair !== null));
}

/** Forgets the PC and everything learned about it. The Alexa key and the home helper aren't about one PC's pairing, but they wake that PC, so they go too. */
export async function forgetPair(): Promise<void> {
  await Promise.all([pairStore.clear(), memoryStore.clear(), wakeStore.clear(), helperStore.clear()]);
}
