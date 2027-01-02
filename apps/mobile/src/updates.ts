import * as Updates from "expo-updates";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppState, Linking } from "react-native";
import { newestApk, RELEASES, type Apk } from "./release";
import { memoryStore } from "./pair";
import { clock } from "./words";

const CHECK_EVERY_MS = 60_000;
/** After a power button, the app may still be waiting for the PC in the background. */
const BUSY_MS = 2 * 60_000;

/**
 * When this copy of the app last looked. It starts at zero because Android may have started the app hours ago, only to draw the widget or
 * answer the notification, so the time the screens appear says nothing about when it last looked.
 */
let checkedAt = 0;

function look(): void {
  if (Date.now() - checkedAt < CHECK_EVERY_MS) return;
  checkedAt = Date.now();
  // Without internet it looks again the next time.
  void download().catch(() => { checkedAt = 0; });
}

async function download(): Promise<boolean> {
  return (await Updates.checkForUpdateAsync()).isAvailable && (await Updates.fetchUpdateAsync()).isNew;
}

/**
 * Android looks for an update when the app starts, but the app can stay alive for days. So it also looks each time someone opens it,
 * and changes to a downloaded update when they leave, where nobody is in the middle of something.
 */
export function useAppUpdates(): void {
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => {
    if (!Updates.isEnabled) return;
    if (!isUpdatePending && AppState.currentState === "active") look();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !isUpdatePending) look();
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

export const LOOK_EVERY_MS = 6 * 60 * 60_000;

/** Fails when GitHub can't be reached. */
export async function findNewApk(): Promise<Apk | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  try {
    const response = await fetch(RELEASES, { headers: { accept: "application/vnd.github+json" }, signal: abort.signal });
    if (!response.ok) throw new Error("GitHub didn't answer.");
    return newestApk(await response.json(), Updates.runtimeVersion ?? "");
  } finally {
    clearTimeout(timer);
  }
}

/** A newer app that has to be installed, because it changes more than an update over the air can. */
export function useNewApk(): Apk | null {
  const current = Updates.runtimeVersion;
  const { data } = useQuery({
    queryKey: ["new-apk", current],
    enabled: Boolean(current),
    staleTime: LOOK_EVERY_MS,
    gcTime: Infinity,
    queryFn: findNewApk,
  });
  return data ?? null;
}

/** The browser downloads it, and Android installs it over this one. */
export const openApk = ({ url }: Apk) => void Linking.openURL(url).catch(() => {});
