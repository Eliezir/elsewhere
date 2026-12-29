import * as Notifications from "expo-notifications";
import { check, checkUntil, sendPower, wakePc, type Checked } from "./check";
import { cardOf, questionCard, type Category, type Shown } from "./card";
import { fetchIcons, iconFile } from "./icons";
import { memoryStore, notifyStore, wakeStore } from "./pair";
import { showsNotification } from "./state";

const ID = "elsewhere-pc";
const CHANNEL = "pc";

const button = (identifier: string, buttonTitle: string, options: Notifications.NotificationAction["options"] = {}): Notifications.NotificationAction => ({ identifier, buttonTitle, options: { opensAppToForeground: false, ...options } });
const BUTTONS: Record<Category, Notifications.NotificationAction[]> = {
  pc_on: [button("sleep", "Sleep"), button("shutdown", "Shut down")],
  pc_asleep: [button("wake", "Wake")],
  // Without a Voice Monkey key the app itself shows how to wake the PC.
  pc_asleep_alexa: [button("open", "Wake", { opensAppToForeground: true })],
  pc_ask_sleep: [button("sleep-now", "Sleep anyway", { isDestructive: true }), button("cancel", "Cancel")],
  pc_ask_shutdown: [button("shutdown-now", "Shut down", { isDestructive: true }), button("cancel", "Cancel")],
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
/** While a question is up, checks must not replace it. */
let askingUntil = 0;

async function put({ card, category, sticky = false }: Shown, force = false): Promise<void> {
  shown = JSON.stringify([card, category]);
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    // The title and text are for the lock screen, a watch, or a phone that can't draw the card.
    content: { title: card.title, body: card.detail, categoryIdentifier: category, sticky, autoDismiss: false, color: "#14664c", data: { force, card: { ...card } } },
    trigger: { channelId: CHANNEL },
  });
}

/** Puts up, changes or takes down the fixed notification. `fresh` posts it again even when nothing changed, because it can be swiped away. */
export async function showNotification({ state, memory, at }: Checked, fresh: boolean): Promise<void> {
  if (Date.now() < askingUntil) return;
  if (!showsNotification(state, memory, await notifyStore.load())) {
    if (shown !== "none") await Notifications.dismissNotificationAsync(ID);
    shown = "none";
    return;
  }
  await fetchIcons(memory.projects.flatMap(({ icon }) => icon ?? [])).catch(() => {});
  const next = cardOf(state, memory, at, (await wakeStore.load()) !== null, iconFile);
  if (fresh || JSON.stringify([next.card, next.category]) !== shown) await put(next);
}

async function ask(action: "sleep" | "shutdown", reason: string | null): Promise<void> {
  askingUntil = Date.now() + 2 * 60_000;
  await put(questionCard(action, reason, await memoryStore.load(), iconFile), reason !== null);
}

async function send(action: "sleep" | "shutdown", force: boolean): Promise<void> {
  const result = await sendPower(action, force);
  if (result.busy) return ask(action, result.reason);
  if (!result.ok) throw new Error(result.error ?? "The PC couldn't do that.");
  await checkUntil(({ state }) => action === "shutdown" || state !== "on", 20_000);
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
  askingUntil = 0;
  try {
    if (actionIdentifier === "shutdown") return await ask("shutdown", null);
    if (actionIdentifier === "sleep") return await send("sleep", false);
    if (actionIdentifier === "sleep-now") return await send("sleep", true);
    if (actionIdentifier === "shutdown-now") return await send("shutdown", notification.request.content.data?.force === true);
    if (actionIdentifier === "wake") {
      await wakePc();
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
