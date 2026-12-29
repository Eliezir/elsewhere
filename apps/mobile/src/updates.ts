import * as Updates from "expo-updates";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { memoryStore } from "./pair";
import { clock } from "./words";

const CHECK_EVERY_MS = 15 * 60_000;
/** After a power button, the app may still be waiting for the PC in the background. */
const BUSY_MS = 2 * 60_000;

async function download(): Promise<boolean> {
  return (await Updates.checkForUpdateAsync()).isAvailable && (await Updates.fetchUpdateAsync()).isNew;
}

/**
 * Android looks for an update when the app starts, but the app can stay alive for days. So it also looks when it comes back to the
 * front, and changes to a downloaded update when it leaves, where nobody is in the middle of something.
 */
export function useAppUpdates(): void {
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => {
    if (!Updates.isEnabled) return;
    let checkedAt = Date.now();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !isUpdatePending && Date.now() - checkedAt > CHECK_EVERY_MS) {
        checkedAt = Date.now();
        void download().catch(() => {});
      }
      if (state !== "background" || !isUpdatePending) return;
      void memoryStore.load().then(({ sent, wakeAt }) => {
        const busy = Math.max(sent?.at ?? 0, wakeAt ?? 0) > Date.now() - BUSY_MS;
        if (!busy && AppState.currentState === "background") return Updates.reloadAsync();
      }).catch(() => {});
    });
    return () => subscription.remove();
  }, [isUpdatePending]);
}

/** For the settings screen. Null where there is nothing to update, such as the web preview. */
export function useVersion(): { title: string; detail: string; press: () => void } | null {
  const { isUpdatePending, isChecking, isDownloading } = Updates.useUpdates();
  const [note, setNote] = useState<string | null>(null);
  if (!Updates.isEnabled) return null;
  const current = Updates.isEmbeddedLaunch || !Updates.createdAt ? "Tap to look for an update" : `Updated ${clock(Updates.createdAt.getTime())}. Tap to look for a new one`;
  return {
    title: `Version ${Updates.runtimeVersion}`,
    detail: isUpdatePending ? "An update is ready. Tap to use it now" : isDownloading ? "Downloading an update" : isChecking ? "Looking for an update" : note ?? current,
    press: () => {
      if (isUpdatePending) return void Updates.reloadAsync().catch(() => setNote("Couldn't switch. Close the app and open it again"));
      setNote(null);
      void download().then((found) => setNote(found ? null : "This is the newest version"), () => setNote("Couldn't look for updates. Check the internet"));
    },
  };
}
