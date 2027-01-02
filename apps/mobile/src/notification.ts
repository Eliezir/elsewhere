import * as Notifications from "expo-notifications";
import { AppRegistry, AppState, Image } from "react-native";
import { check, checkUntil, keepOn, sendPower, shutDownWhenFinished, switchLights, wakePc, type Checked } from "./check";
import { busyCard, cardOf, questionCard, type CardLook, type Category, type Shown } from "./card";
import { fetchIcons, iconFile } from "./icons";
import { sceneNow } from "./look";
import { native } from "./native";
import { memoryStore, newsStore, notifyStore, skippedStore, wakeWays } from "./pair";
import { pictureOf } from "./pictures";
import { goneKey, leavesAt, noticeOf, showsNotification } from "./state";
import { DANGER, paperOf } from "./theme";
import type { TileAction } from "./tile";
import { findNewApk, LOOK_EVERY_MS } from "./updates";

const ID = "elsewhere-pc";
const CHANNEL = "pc";
/** What went wrong with the last action. Gone once another one starts. */
const PROBLEM = `${ID}-problem`;
const NEWS = "elsewhere-new-version";
const NEWS_CHANNEL = "new-versions";
const PROBLEM_CHANNEL = "problems";
/** As quiet as the PC's card, but not "low": Android 16 folds two low ones together, and the card loses its picture and buttons. */
const QUIET = { importance: Notifications.AndroidImportance.DEFAULT, sound: null, enableVibrate: false, showBadge: false } as const;

const button = (identifier: string, buttonTitle: string, options: Notifications.NotificationAction["options"] = {}): Notifications.NotificationAction => ({ identifier, buttonTitle, options: { opensAppToForeground: false, ...options } });
const BUTTONS: Record<Category, Notifications.NotificationAction[]> = {
  pc_on: [button("sleep", "Sleep"), button("shutdown", "Shut down")],
  pc_on_lights: [button("sleep", "Sleep"), button("shutdown", "Shut down"), button("lights", "Lights")],
  pc_finish: [button("sleep", "Sleep"), button("unfinish", "Keep it on")],
  pc_finish_lights: [button("sleep", "Sleep"), button("unfinish", "Keep it on"), button("lights", "Lights")],
  pc_leaving: [button("keep", "Keep it on")],
  pc_asleep: [button("wake", "Wake")],
  // Without a Voice Monkey key the app itself shows how to wake the PC.
  pc_asleep_alexa: [button("open", "Wake", { opensAppToForeground: true })],
  // `modules/pc-card` sends this one straight to Tailscale. If it couldn't, opening the app turns it on too.
  pc_tailscale: [button("tailscale", "Turn it on", { opensAppToForeground: true })],
  pc_ask_sleep: [button("sleep-now", "Sleep anyway", { isDestructive: true }), button("cancel", "Cancel")],
  pc_ask_shutdown: [button("shutdown-now", "Shut down", { isDestructive: true }), button("cancel", "Cancel")],
  pc_ask_shutdown_finish: [button("shutdown-now", "Shut down", { isDestructive: true }), button("finish", "When finished"), button("cancel", "Cancel")],
};

export async function setUpNotification(): Promise<void> {
  // Quiet in the app too: it stays in the drawer and never pops up.
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "PC is on", description: "Stays in the drawer while the PC is on and you're out.", importance: Notifications.AndroidImportance.LOW,
    // On the lock screen it follows the phone's own setting for hiding private notifications.
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE, showBadge: false,
  });
  await Notifications.setNotificationChannelAsync(NEWS_CHANNEL, { name: "New versions", description: "Once for each version you can install.", ...QUIET });
  await Notifications.setNotificationChannelAsync(PROBLEM_CHANNEL, { name: "Problems", description: "When something you tapped didn't work.", ...QUIET });
  await Promise.all(Object.entries(BUTTONS).map(([category, actions]) => Notifications.setNotificationCategoryAsync(category, actions)));
}

/** Android asks once. After a no, only the phone's settings can turn it on. */
export async function askToNotify(): Promise<boolean> {
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (now.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}

let shown = "";
/** While a question or an answer to a tap is up, checks must not replace it. */
let heldUntil = 0;

/** Sent along with every card, so a new theme needs no new install. */
async function lookOf(lit: boolean): Promise<CardLook> {
  const scene = await sceneNow();
  const { base, text, main, onMain, loneKey, accent } = paperOf(scene);
  const picture = pictureOf(scene, lit);
  return { picture: picture === null ? null : Image.resolveAssetSource(picture)?.uri ?? null, base, ink: text, main, onMain, key: loneKey, danger: DANGER, onDanger: "#ffffff", bar: accent };
}

const keyOf = ({ card, category }: Shown, look: CardLook) => JSON.stringify([card, category, look]);

async function put(next: Shown, force = false): Promise<void> {
  const { card, category, sticky = false } = next;
  const look = await lookOf(card.lit);
  shown = keyOf(next, look);
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    // The title and text are for the lock screen, a watch, or a phone that can't draw the card.
    content: { title: card.title, body: card.detail, categoryIdentifier: category, sticky, autoDismiss: false, color: "#14664c", data: { force, card: { ...card, look } } },
    trigger: { channelId: CHANNEL },
  });
}

const isUp = async () => (await Notifications.getPresentedNotificationsAsync().catch(() => [])).some(({ request }) => request.identifier === ID);

/** Puts up, changes or takes down the fixed notification. `fresh` posts it again even when nothing changed, because the one that says the PC is on can be swiped away. */
export async function showNotification({ state: found, memory, at, net }: Pick<Checked, "state" | "memory" | "at"> & Partial<Pick<Checked, "net">>, fresh: boolean): Promise<void> {
  const { alexa, helper } = await wakeWays();
  const state = noticeOf(found, memory, helper !== null && alexa === null);
  if (Date.now() < heldUntil) return;
  if (!showsNotification(state, memory, await notifyStore.load(), net?.mobile)) {
    if (shown !== "none") await Notifications.dismissNotificationAsync(ID);
    shown = "none";
    return;
  }
  const off = state === "tailscale-off";
  const gone = goneKey(state, memory);
  // Said once, and swiped away since.
  if ((off ? memory.toldOff : gone !== null && memory.toldGone === gone) && !(await isUp())) return;
  if (state === "on") await fetchIcons(memory.projects.flatMap(({ icon }) => icon ?? [])).catch(() => {});
  const next = cardOf(state, memory, at, alexa !== null || helper !== null, iconFile);
  const key = keyOf(next, await lookOf(next.card.lit));
  // It may have been held while the pictures came in.
  if (Date.now() < heldUntil) return;
  if (fresh || key !== shown) await put(next);
  if (off) await memoryStore.update((current) => (current.toldOff ? current : { ...current, toldOff: true }));
  else if (gone !== null && memory.toldGone !== gone) await memoryStore.update((current) => ({ ...current, toldGone: gone }));
}

/** Says once that a version can be installed. For the background check: the open app has a card for it, and a tap here leads to that card. */
export async function tellNewVersion(): Promise<void> {
  const { lookedAt, told } = await newsStore.load();
  // `abs`, because a clock that was once ahead would stop it for good.
  if (AppState.currentState === "active" || (await notifyStore.load()) === "never" || Math.abs(Date.now() - lookedAt) < LOOK_EVERY_MS) return;
  const version = (await findNewApk())?.version;
  const isNew = version !== undefined && version !== told && version !== (await skippedStore.load());
  await newsStore.update(() => ({ lookedAt: Date.now(), told: isNew ? version : told }));
  if (isNew) await Notifications.scheduleNotificationAsync({ identifier: NEWS, content: { title: `Elsewhere ${version} is out`, body: "Open the app to download it", color: "#14664c" }, trigger: { channelId: NEWS_CHANNEL } });
}

/** The card was on screen, so the notification has nothing left to say. */
export async function sawNewVersion(version: string): Promise<void> {
  await newsStore.update((news) => (news.told === version ? news : { ...news, told: version }));
  await Notifications.dismissNotificationAsync(NEWS).catch(() => {});
}

let leaving: Promise<void> | null = null;
/** Follows the PC until it's gone, also after the app is put away. Keeps the countdown moving and says how it ended. */
export function seeOff(): Promise<void> {
  if (!leaving && AppState.currentState === "active") native?.keepRunning();
  return (leaving ??= (async () => {
    let seen = false;
    for (;;) {
      const memory = await memoryStore.load();
      if (!memory.sent || memory.sent.gone) return;
      // The widget only changes with a check, and one that was already on its way still says "on".
      if (!seen) void check().then((checked) => { seen ||= checked?.state === "leaving"; });
      if (Date.now() < leavesAt(memory.sent)) await showNotification({ state: "leaving", memory, at: Date.now() }, false);
      else if ((await check())?.state !== "leaving") return;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  })().finally(() => { leaving = null; }));
}
// Started by `keepRunning`. Android lets the app go on until this is done.
AppRegistry.registerHeadlessTask("elsewhere-see-off", () => seeOff);

/** Answers a tap at once, and holds that while `work` waits for the PC. */
async function busy<T>(doing: Parameters<typeof busyCard>[0], work: () => Promise<T>): Promise<T> {
  heldUntil = Date.now() + 60_000;
  try {
    await Notifications.dismissNotificationAsync(PROBLEM);
    await put(busyCard(doing, await memoryStore.load()));
    return await work();
  } finally {
    heldUntil = 0;
  }
}

async function ask(action: "sleep" | "shutdown", reason: string | null): Promise<void> {
  heldUntil = Date.now() + 2 * 60_000;
  const memory = await memoryStore.load();
  await put(questionCard(action, reason, memory, iconFile), reason !== null);
}

async function send(action: "sleep" | "shutdown", force: boolean): Promise<void> {
  const result = await busy(action, () => sendPower(action, force));
  if (result.busy) return ask(action, result.reason);
  if (!result.ok) throw new Error(result.error ?? "The PC couldn't do that.");
  await seeOff();
}

/** Its own notification: the next check would replace the fixed one before it was read. */
async function failed(error: unknown): Promise<void> {
  await Notifications.scheduleNotificationAsync({ identifier: PROBLEM, content: { title: "That didn't work", body: error instanceof Error ? error.message : "Something went wrong." }, trigger: { channelId: PROBLEM_CHANNEL } });
}

/** After a tap on the quick settings tile. A question or a refusal goes into the notifications, because a tile has no room for one. */
async function onTile({ action }: { action: TileAction }): Promise<void> {
  heldUntil = 0;
  try {
    if (action === "SLEEP") {
      await send("sleep", false);
      // Also when the PC was busy: the tile would go on saying it's asking. A question in the notification stays up.
      await check(5_000);
      return;
    }
    if (action === "WAKE") {
      await busy("wake", wakePc);
      await checkUntil(({ state }) => state === "on", 24_000);
      return;
    }
  } catch (error) {
    await failed(error);
  }
  shown = "";
  await check(5_000);
}
AppRegistry.registerHeadlessTask("elsewhere-tile", () => onTile);

/** Tailscale was just asked to turn on, without a screen of this app. Says so when it didn't. */
async function onTailscale({ action }: { action: "STARTED" | "MISSING" }): Promise<void> {
  const wait = () => checkUntil(({ state }) => state !== "tailscale-off", 20_000);
  const checked = action === "MISSING" ? null : (await isUp()) ? await busy("tailscale", wait) : await wait();
  if (action === "MISSING") await failed(new Error("Tailscale isn't on this phone."));
  else if (checked?.state === "tailscale-off") await failed(new Error("Tailscale didn't turn on. Open it to see why."));
  shown = "";
  await check(5_000);
}
AppRegistry.registerHeadlessTask("elsewhere-tailscale", () => onTailscale);

/**
 * Runs a notification button, once. The same tap can come from the background task and again when the app opens,
 * even much later, and a PC must not go to sleep twice.
 */
export async function handleTap({ actionIdentifier, notification }: Notifications.NotificationResponse): Promise<void> {
  if (notification.request.identifier !== ID || actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  const tap = `${actionIdentifier}@${notification.date}`;
  let first = false;
  await memoryStore.update((memory) => {
    first = memory.handledTap !== tap;
    return first ? { ...memory, handledTap: tap } : memory;
  });
  if (!first) return;
  heldUntil = 0;
  try {
    if (actionIdentifier === "tailscale") return;
    if (actionIdentifier === "shutdown") return await ask("shutdown", null);
    if (actionIdentifier === "sleep") return await send("sleep", false);
    if (actionIdentifier === "sleep-now") return await send("sleep", true);
    if (actionIdentifier === "shutdown-now") return await send("shutdown", notification.request.content.data?.force === true);
    if (actionIdentifier === "finish") await busy("finish", () => shutDownWhenFinished(true));
    if (actionIdentifier === "unfinish") await busy("keep", () => shutDownWhenFinished(false));
    if (actionIdentifier === "lights") await busy("lights", switchLights);
    if (actionIdentifier === "keep") {
      await busy("keep", keepOn);
      await leaving;
    }
    if (actionIdentifier === "wake") {
      await busy("wake", wakePc);
      await checkUntil(({ state }) => state === "on", 24_000);
      return;
    }
    shown = "";
    await check(5_000);
  } catch (error) {
    await failed(error);
    shown = "";
    await check(5_000);
  }
}
