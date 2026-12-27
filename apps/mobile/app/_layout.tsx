import { Caprasimo_400Regular } from "@expo-google-fonts/caprasimo";
import { Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold } from "@expo-google-fonts/figtree";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { loadPair, usePair } from "../src/pair";
import { color } from "../src/theme";

void SplashScreen.preventAutoHideAsync();
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export default function Layout() {
  const [fonts, fontError] = useFonts({ Caprasimo_400Regular, Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold });
  const pair = usePair();
  const ready = (fonts || fontError !== null) && pair !== undefined;

  useEffect(() => void loadPair(), []);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  // Stops asking the PC while the app is in the background.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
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
