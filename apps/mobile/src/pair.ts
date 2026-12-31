import { pairLink, parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { EMPTY, hiddenFrom, type Memory, type Notify, type Part } from "./state";
import { createStore } from "./store";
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
export const wakeStore = createStore<WakeKey | null>("elsewhere.wake", null, (text) => JSON.parse(text) as WakeKey);

/** Forgets the PC and everything learned about it. The Alexa key isn't about one PC's pairing, but it wakes that PC, so it goes too. */
export async function forgetPair(): Promise<void> {
  await Promise.all([pairStore.clear(), memoryStore.clear(), wakeStore.clear()]);
}
