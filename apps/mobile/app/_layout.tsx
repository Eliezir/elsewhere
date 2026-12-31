import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold } from "@expo-google-fonts/figtree";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { startBackground } from "../src/background";
import { openedApp } from "../src/tailscale";
import { helperStore, hiddenStore, lookStore, memoryStore, notifyStore, pairStore, settleLook, skippedStore, wakeStore, welcomedStore } from "../src/pair";
import { color } from "../src/theme";
import { useAppUpdates } from "../src/updates";

void SplashScreen.preventAutoHideAsync();
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export default function Layout() {
  const [fonts, fontError] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold, Figtree_800ExtraBold });
  const pair = pairStore.use();
  const look = lookStore.use();
  useAppUpdates();
  const ready = (fonts || fontError !== null) && pair !== undefined && Boolean(look);

  useEffect(() => {
    void Promise.all([pairStore.load(), memoryStore.load(), notifyStore.load(), wakeStore.load(), helperStore.load(), hiddenStore.load(), skippedStore.load(), welcomedStore.load(), settleLook()]);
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
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background } }} />
    </QueryClientProvider>
  );
}
