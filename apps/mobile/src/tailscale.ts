import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { checkUntil } from "./check";
import { native } from "./native";

interface Turning { busy: boolean; error: string | null; /** Tailscale isn't on this phone. */ missing: boolean }
const IDLE: Turning = { busy: false, error: null, missing: false };

let now = IDLE;
const listeners = new Set<() => void>();
const set = (next: Turning) => {
  now = next;
  listeners.forEach((listener) => listener());
};
/** The same on every screen, also when the notification or the widget asked for it. */
export const useTailscale = (): Turning => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
}, () => now, () => IDLE);
export const forgetTailscaleError = () => { if (!now.busy) set(IDLE); };

/** Android only lets an app that's on the screen open another one. After a tap on the notification that takes a moment. */
const onScreen = () => AppState.currentState === "active" ? Promise.resolve() : new Promise<void>((resolve) => {
  const done = () => {
    clearTimeout(timer);
    change.remove();
    resolve();
  };
  const timer = setTimeout(done, 5_000);
  const change = AppState.addEventListener("change", (state) => { if (state === "active") done(); });
});

/** Turns Tailscale on and waits until it is. What went wrong is on the home screen. */
export async function turnOnTailscale(): Promise<void> {
  if (now.busy) return;
  set({ ...IDLE, busy: true });
  try {
    if (!native) return set({ ...IDLE, error: "This version can't turn it on. Open Tailscale and turn it on there." });
    await onScreen();
    if (!native.turnOnTailscale()) return set({ busy: false, error: "Tailscale isn't on this phone.", missing: true });
    const checked = await checkUntil(({ state }) => state !== "tailscale-off", 20_000);
    set(checked && checked.state !== "tailscale-off" ? IDLE : { ...IDLE, error: "Tailscale didn't turn on. Open it to see why." });
  } catch {
    set({ ...IDLE, error: "Tailscale didn't turn on. Open it to see why." });
  }
}
