import { pairLink, parsePairLink, type PhonePair } from "@vmc/shared/phone";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { useSyncExternalStore } from "react";

const KEY = "elsewhere.pair";
// SecureStore has no web version. The web build is only a layout preview, so it keeps nothing.
const store = Platform.OS === "web" ? { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} } : SecureStore;

let pair: PhonePair | null | undefined;
const listeners = new Set<() => void>();
const publish = (next: PhonePair | null) => {
  pair = next;
  listeners.forEach((listener) => listener());
};

export async function loadPair(): Promise<void> {
  const saved = await store.getItemAsync(KEY).catch(() => null);
  if (pair === undefined) publish(saved ? parsePairLink(saved) : null);
}

export async function savePair(next: PhonePair): Promise<void> {
  await store.setItemAsync(KEY, pairLink(next));
  publish(next);
}

export async function forgetPair(): Promise<void> {
  await store.deleteItemAsync(KEY);
  publish(null);
}

/** Undefined while it loads. */
export function usePair(): PhonePair | null | undefined {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => pair, () => undefined);
}
