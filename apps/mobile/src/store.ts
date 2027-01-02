import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

// SecureStore has no web version. The web build is only a layout preview, so it keeps nothing.
const secure = Platform.OS === "web" ? { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} } : SecureStore;

/** One saved value, shared by the screens, the widget and the notification. */
export function createStore<T>(key: string, empty: T, parse: (text: string) => T, format: (value: T) => string = JSON.stringify) {
  let value: T | undefined;
  let loading: Promise<T> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: T) => {
    value = next;
    listeners.forEach((listener) => listener());
  };
  const load = (): Promise<T> => {
    if (value !== undefined) return Promise.resolve(value);
    return (loading ??= secure.getItemAsync(key).then((text) => (text === null ? empty : parse(text))).catch(() => empty).then((saved) => {
      if (value === undefined) publish(saved);
      return value as T;
    }));
  };
  return {
    load,
    async save(next: T): Promise<void> {
      await secure.setItemAsync(key, format(next));
      publish(next);
    },
    async clear(): Promise<void> {
      await secure.deleteItemAsync(key);
      publish(empty);
    },
    /** Changes the value from its latest version, and never fails: what it holds can be learned again. */
    async update(change: (current: T) => T): Promise<T> {
      const current = await load();
      const next = change(value ?? current);
      if (next === value) return next;
      publish(next);
      await secure.setItemAsync(key, format(next)).catch(() => {});
      return next;
    },
    /** For what isn't a screen. */
    onChange: (listener: () => void): void => void listeners.add(listener),
    /** Undefined while it loads. */
    use: (): T | undefined => useSyncExternalStore((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, () => value, () => undefined),
  };
}
