import type { NotificationTestResult, WeeklyCleanupReview } from "@vmc/shared";
import { Notification } from "electron";
import { createNotifier, type NotifySection } from "./notifier";
import { getPrefs } from "./prefs";

type Sink = (title: string, body: string, section: NotifySection) => void;

let open: (section: string) => void = () => undefined;
const alive = new Set<Notification>();

const TEST_TIMEOUT_MS = 3_000;

function showNotification(
  title: string,
  body: string,
  section: NotifySection,
  report?: (result: NotificationTestResult) => void,
): (() => void) | undefined {
  let notification: Notification | undefined;
  try {
    if (!Notification.isSupported()) {
      report?.("unsupported");
      return;
    }
    const native = new Notification({ title, body });
    notification = native;
    alive.add(native);
    native.once("show", () => report?.("shown"));
    native.once("failed", () => {
      alive.delete(native);
      report?.("failed");
    });
    native.once("click", () => {
      alive.delete(native);
      open(section);
    });
    native.once("close", () => {
      alive.delete(native);
      report?.("unconfirmed");
    });
    native.show();
    return () => {
      alive.delete(native);
      native.removeAllListeners();
      try {
        native.close();
      } catch {
        // The test result already records that delivery could not be confirmed.
      }
    };
  } catch {
    if (notification) alive.delete(notification);
    report?.("failed");
  }
}

const sink: Sink = (title, body, section) => {
  showNotification(title, body, section);
};

export function notifySleepWarning(): void {
  sink("This PC sleeps in 1 minute", "Nothing is running. Move the mouse or press a key to keep it awake.", "settings");
}

export function notifyNewVersion(version: string, current: string): void {
  sink(`Elsewhere ${version} is out`, `This computer has ${current}. The link is at the bottom of Settings.`, "settings");
}

export const notifier = createNotifier({ show: sink, now: () => Date.now(), prefs: getPrefs });

export function installNotifications(openSection: (section: string) => void): void {
  open = openSection;
}

export function sendTestNotification(): Promise<NotificationTestResult> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      dispose?.();
      resolve("unconfirmed");
    }, TEST_TIMEOUT_MS);
    const dispose = showNotification("Elsewhere test notification", "This is a test from Settings.", "settings", (result) => {
      clearTimeout(timeout);
      resolve(result);
    });
  });
}

export function sendWeeklyCleanupNotification(name: string, review: WeeklyCleanupReview): void {
  const count = review.caches.filter((item) => item.state === "measured" && item.bytes > 0).length;
  if (count === 0) return;
  const free = review.freeBytes === null ? "" : `${(review.freeBytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 })} GiB free in WSL. `;
  sink(`Review WSL storage on ${name}`, `${free}${count} cache ${count === 1 ? "folder" : "folders"} to review. Nothing was deleted.`, "storage");
}

export function sendCleanupNotification(title: string, body: string): void {
  sink(title, body, "storage");
}
