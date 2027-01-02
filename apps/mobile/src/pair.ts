import { pairLink, parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { LookSchema, NEW_LOOK, type Look } from "@vmc/shared/theme";
import { TownSchema, WeatherSchema, type Town, type Weather } from "@vmc/shared/weather";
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
/** When the phone last looked for a new version with the app closed, and the newest one it knows about. */
export const newsStore = createStore<{ lookedAt: number; told: string }>("elsewhere.news", { lookedAt: 0, told: "" }, (text) => {
  const saved = JSON.parse(text) as { lookedAt?: unknown; told?: unknown };
  return { lookedAt: Number(saved.lookedAt) || 0, told: String(saved.told ?? "") };
});
/** Whether opening the app turns Tailscale on. */
export const autoTailscaleStore = createStore<boolean>("elsewhere.auto-tailscale", true, (text) => text !== "false", String);
/** The theme. */
export const lookStore = createStore<Look>("elsewhere.look", NEW_LOOK, (text) => LookSchema.parse(JSON.parse(text)));
/** The town the Weather theme follows, typed by hand. */
export const townStore = createStore<Town | null>("elsewhere.town", null, (text) => TownSchema.parse(JSON.parse(text)));
/** The last reading, kept so the app opens under the right sky. */
export const weatherStore = createStore<{ town: string; weather: Weather } | null>("elsewhere.weather", null, (text) => {
  const saved = JSON.parse(text) as { town?: unknown; weather?: unknown };
  return typeof saved.town === "string" ? { town: saved.town, weather: WeatherSchema.parse(saved.weather) } : null;
});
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

/** Forgets the PC and everything learned about it. The Alexa key and the home helper aren't about one PC's pairing, but they wake that PC, so they go too. */
export async function forgetPair(): Promise<void> {
  await Promise.all([pairStore.clear(), memoryStore.clear(), wakeStore.clear(), helperStore.clear()]);
}
