import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { startBackground } from "../src/background";
import { LookProvider } from "../src/look";
import { openedApp } from "../src/tailscale";
import { helperStore, hiddenStore, lookStore, memoryStore, notifyStore, pairStore, skippedStore, townStore, wakeStore, weatherStore, welcomedStore } from "../src/pair";
import { SPLASH } from "../src/theme";
import { useAppUpdates } from "../src/updates";

void SplashScreen.preventAutoHideAsync();
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export default function Layout() {
  const pair = pairStore.use();
  const look = lookStore.use();
  useAppUpdates();
  const ready = pair !== undefined && look !== undefined;

  useEffect(() => {
    void Promise.all([pairStore.load(), memoryStore.load(), notifyStore.load(), wakeStore.load(), helperStore.load(), hiddenStore.load(), skippedStore.load(), welcomedStore.load(), lookStore.load(), townStore.load(), weatherStore.load()]);
    void startBackground();
  }, []);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  // Stops asking the PC while the app is in the background, and turns Tailscale on when it comes back.
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (AppState.currentState === "active") void openedApp();
    const subscription = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active");
      if (state === "active") void openedApp();
    });
    return () => subscription.remove();
  }, []);

  if (!ready) return null;
  return (
    <QueryClientProvider client={client}>
      <LookProvider><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: SPLASH } }} /></LookProvider>
    </QueryClientProvider>
  );
}
