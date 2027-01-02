import { NEW_LOOK, sceneOfLook, type Look as Choice, type SceneId } from "@vmc/shared/theme";
import { readWeather, sceneryOf, WEATHER_EVERY_MS, type Scenery, type Town, type Weather } from "@vmc/shared/weather";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, AppState, useColorScheme } from "react-native";
import { native } from "./native";
import { lookStore, townStore, weatherStore } from "./pair";
import { paperOf, type Paper } from "./theme";

interface Showing { scene: SceneId; /** Only in the Weather theme. */ falling: Scenery["falling"]; /** The last reading of the chosen town. */ weather: Weather | null; paper: Paper }

const Look = createContext<Showing>({ scene: "forest", falling: null, weather: null, paper: paperOf("forest") });
/** What the chosen theme shows right now. */
export const useShowing = () => useContext(Look);
/** The colours to draw with. */
export const usePaper = () => useContext(Look).paper;

const keyOf = (town: Town) => `${town.lat},${town.lon}`;

function showingOf(look: Choice, town: Town | null, last: { town: string; weather: Weather } | null, systemDark: boolean): Showing {
  const weather = town && last?.town === keyOf(town) ? last.weather : null;
  const sky = sceneryOf(weather);
  const scene = sceneOfLook(look, { systemDark, weather: sky.place });
  return { scene, falling: look.theme === "weather" ? sky.falling : null, weather, paper: paperOf(scene) };
}

/** For the widget and the notification, which Android can draw without any screen. */
export const sceneNow = async (): Promise<SceneId> =>
  showingOf(await lookStore.load(), await townStore.load(), await weatherStore.load(), native?.isDark() ?? Appearance.getColorScheme() === "dark").scene;
let asking = "";
/** Asks at most every 20 minutes, and only in the Weather theme. */
export async function refreshWeather(): Promise<void> {
  const [look, town, last] = await Promise.all([lookStore.load(), townStore.load(), weatherStore.load()]);
  if (look.theme !== "weather" || !town) return;
  const key = keyOf(town);
  if (asking === key || (last?.town === key && Date.now() - last.weather.at < WEATHER_EVERY_MS)) return;
  asking = key;
  try {
    const weather = await readWeather(town);
    await weatherStore.update(() => ({ town: key, weather }));
  } catch { /* It's asked again in a minute. */ } finally {
    asking = "";
  }
}

export function LookProvider({ children }: { children: ReactNode }) {
  const look = lookStore.use();
  const town = townStore.use();
  const last = weatherStore.use();
  const systemDark = useColorScheme() === "dark";
  const [minute, setMinute] = useState(0);
  const changes = look?.theme === "weather";
  // Sunrise and sunset come between two readings, and timers stop while the app is in the background.
  useEffect(() => {
    if (!changes) return;
    const check = () => { setMinute((n) => n + 1); void refreshWeather(); };
    check();
    const timer = setInterval(check, 60_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") check(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [changes, town]);
  // `minute` asks for the sky of now.
  const showing = useMemo(() => showingOf(look ?? NEW_LOOK, town ?? null, last ?? null, systemDark), [look, town, last, systemDark, minute]);
  return <Look.Provider value={showing}>{children}</Look.Provider>;
}
