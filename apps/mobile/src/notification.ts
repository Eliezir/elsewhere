import * as Notifications from "expo-notifications";
import { AppRegistry, AppState } from "react-native";
import { check, checkUntil, keepOn, sendPower, shutDownWhenFinished, switchLights, wakePc, type Checked } from "./check";
import { busyCard, cardOf, questionCard, type Category, type Shown } from "./card";
import { fetchIcons, iconFile } from "./icons";
import { native } from "./native";
import { memoryStore, notifyStore, wakeStore } from "./pair";
import { leavesAt, noticeOf, showsNotification } from "./state";
import { turnOnTailscale } from "./tailscale";

const ID = "elsewhere-pc";
const CHANNEL = "pc";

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
  // Only an app that's on the screen can turn Tailscale on.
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

async function put({ card, category, sticky = false }: Shown, force = false): Promise<void> {
  shown = JSON.stringify([card, category]);
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    // The title and text are for the lock screen, a watch, or a phone that can't draw the card.
    content: { title: card.title, body: card.detail, categoryIdentifier: category, sticky, autoDismiss: false, color: "#14664c", data: { force, card: { ...card } } },
    trigger: { channelId: CHANNEL },
  });
}

const isUp = async () => (await Notifications.getPresentedNotificationsAsync().catch(() => [])).some(({ request }) => request.identifier === ID);

/** Puts up, changes or takes down the fixed notification. `fresh` posts it again even when nothing changed, because it can be swiped away. */
export async function showNotification({ state: found, memory, at, net }: Pick<Checked, "state" | "memory" | "at"> & Partial<Pick<Checked, "net">>, fresh: boolean): Promise<void> {
  const state = noticeOf(found, memory);
  if (Date.now() < heldUntil) return;
  if (!showsNotification(state, memory, await notifyStore.load(), net?.mobile)) {
    if (shown !== "none") await Notifications.dismissNotificationAsync(ID);
    shown = "none";
    return;
  }
  const off = state === "tailscale-off";
  if (off && memory.toldOff && !(await isUp())) return;
  if (state === "on") await fetchIcons(memory.projects.flatMap(({ icon }) => icon ?? [])).catch(() => {});
  const next = cardOf(state, memory, at, (await wakeStore.load()) !== null, iconFile);
  // It may have been held while the pictures came in.
  if (Date.now() < heldUntil) return;
  if (fresh || JSON.stringify([next.card, next.category]) !== shown) await put(next);
  if (off) await memoryStore.update((current) => (current.toldOff ? current : { ...current, toldOff: true }));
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
    await put(busyCard(doing, await memoryStore.load()));
    return await work();
  } finally {
    heldUntil = 0;
  }
}

async function ask(action: "sleep" | "shutdown", reason: string | null): Promise<void> {
  heldUntil = Date.now() + 2 * 60_000;
  const memory = await memoryStore.load();
  // 0.3.0 can only draw two buttons, and one of them has to be Cancel.
  await put(questionCard(action, reason, { ...memory, canFinish: memory.canFinish && native !== null }, iconFile), reason !== null);
}

async function send(action: "sleep" | "shutdown", force: boolean): Promise<void> {
  const result = await busy(action, () => sendPower(action, force));
  if (result.busy) return ask(action, result.reason);
  if (!result.ok) throw new Error(result.error ?? "The PC couldn't do that.");
  await seeOff();
}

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
    if (actionIdentifier === "tailscale") return await turnOnTailscale();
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
    // Its own notification: the next check would replace the fixed one before it was read.
    await Notifications.scheduleNotificationAsync({ identifier: `${ID}-problem`, content: { title: "That didn't work", body: error instanceof Error ? error.message : "Something went wrong." }, trigger: { channelId: CHANNEL } });
    shown = "";
    await check(5_000);
  }
}
