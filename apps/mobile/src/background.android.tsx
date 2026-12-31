import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState } from "react-native";
import { registerWidgetTaskHandler, requestPinWidget, requestWidgetUpdate, type WidgetInfo } from "react-native-android-widget";
import { check, checkUntil, followChecks, keepOn, sendPower, shutDownWhenFinished, switchLights, wakePc, type Checked } from "./check";
import { forgetIcons } from "./icons";
import { native } from "./native";
import { handleTap, setUpNotification, showNotification } from "./notification";
import { pairStore, wakeWays } from "./pair";
import { EMPTY } from "./state";
import { tileOf } from "./tile";
import { PcWidget, type WidgetView } from "./Widget";

export { askToNotify, seeOff } from "./notification";
export const canPinWidget = true;

const WIDGET = "Pc";
const CHECK_TASK = "elsewhere-check";
const TAP_TASK = "elsewhere-tap";

let last: Checked | null = null;
let drawn = "";

const draw = (view: WidgetView) => ({ width, height }: WidgetInfo) => <PcWidget view={view} width={width} height={height} />;
const viewOf = async (checked: Checked | null, extra: Pick<WidgetView, "question" | "problem"> = {}): Promise<WidgetView> => {
  const { alexa, helper } = await wakeWays();
  return { checked, canWake: alexa !== null || helper !== null, ...extra };
};

function setTile({ checked, canWake }: WidgetView): void {
  const { label, detail, on, action } = tileOf(checked?.state ?? null, checked?.memory ?? EMPTY, canWake);
  native?.setTile(label, detail, on, action);
}

/** The open app checks every few seconds; the widget is only drawn again when it would look different, or every 5 minutes for its clock. */
async function follow(checked: Checked): Promise<void> {
  last = checked;
  const view = await viewOf(checked);
  const { memory, state } = checked;
  const next = JSON.stringify([state, memory.name, memory.working, memory.agents, memory.freeGb && Math.round(memory.freeGb), memory.sent, memory.stayed, memory.finish, memory.canFinish, memory.lights, view.canWake, Math.floor(checked.at / 300_000)]);
  const changed = next !== drawn;
  drawn = next;
  setTile(view);
  await Promise.all([
    changed ? requestWidgetUpdate({ widgetName: WIDGET, renderWidget: draw(view) }) : null,
    showNotification(checked, AppState.currentState !== "active"),
  ]);
}

async function onWidget(action: string | undefined, info: WidgetInfo, render: (view: JSX) => void): Promise<void> {
  const show = async (extra?: Pick<WidgetView, "question" | "problem">) => {
    // Android may have started the app just for this tap, with nothing known yet.
    last ??= await check(5_000);
    render(draw(await viewOf(last, extra))(info));
  };
  try {
    if (action === "SLEEP" || action === "SLEEP_ANYWAY") {
      const result = await sendPower("sleep", action === "SLEEP_ANYWAY");
      if (result.busy) return await show({ question: `Still running: ${result.reason}. Sleep anyway?` });
      if (!result.ok) return await show({ problem: result.error ?? "The PC couldn't do that." });
      last = await checkUntil(({ state }) => state !== "on" && state !== "leaving", 18_000);
    } else if (action === "KEEP") {
      await keepOn();
      last = await check(6_000);
    } else if (action === "FINISH" || action === "UNFINISH") {
      last = await shutDownWhenFinished(action === "FINISH");
    } else if (action === "LIGHTS") {
      await switchLights();
      last = await check(6_000);
    } else if (action === "WAKE") {
      await wakePc();
      last = await checkUntil(({ state }) => state === "on", 22_000);
    } else {
      last = await check(6_000);
    }
    await show();
  } catch (error) {
    // The PC may be gone, or Tailscale off, which has its own button.
    last = await check(5_000);
    await show(last?.state === "tailscale-off" ? {} : { problem: error instanceof Error ? error.message : "Something went wrong." });
  }
}
type JSX = React.JSX.Element;

// Android can start the app only to run one of these, so they are set up when this file loads, before any screen.
followChecks(follow);
registerWidgetTaskHandler(async ({ widgetAction, clickAction, widgetInfo, renderWidget }) => {
  if (widgetAction === "WIDGET_DELETED") return;
  // Resizing must feel immediate, so it draws the last answer again.
  if (widgetAction === "WIDGET_RESIZED" && last) return renderWidget(draw(await viewOf(last))(widgetInfo));
  await onWidget(clickAction, widgetInfo, renderWidget);
});
TaskManager.defineTask(CHECK_TASK, async () => {
  await check(10_000);
  return BackgroundTask.BackgroundTaskResult.Success;
});
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TAP_TASK, async ({ data }) => {
  if (data && "actionIdentifier" in data) await handleTap(data as Notifications.NotificationResponse);
});
const ready = setUpNotification().then(() => Notifications.registerTaskAsync(TAP_TASK)).catch(() => {});

/** While the app is open. The background task covers the rest. */
export async function startBackground(): Promise<void> {
  Notifications.addNotificationResponseReceivedListener((response) => void handleTap(response));
  await ready;
  await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 }).catch(() => {});
}

export const pinWidget = (): Promise<boolean> => requestPinWidget({ widgetName: WIDGET }).catch(() => false);

/** After the setting changed, or the PC was forgotten. */
export async function refreshNotification(): Promise<void> {
  if ((await pairStore.load()) === null) {
    last = null;
    drawn = "";
    forgetIcons();
    await Notifications.dismissAllNotificationsAsync();
    const view = await viewOf(null);
    setTile(view);
    await requestWidgetUpdate({ widgetName: WIDGET, renderWidget: draw(view) });
  } else if (last) await showNotification(last, true);
}
