import { PALETTES, sceneOfLook, sceneryOf, WEATHER_EVERY_MS, WeatherSchema, type SceneId, type Scenery, type Town, type Weather } from "@vmc/shared";
import { useSyncExternalStore } from "react";
import { snapshot, subscribe } from "./settings";

export interface Showing { scene: SceneId; /** Only in the Weather theme. */ falling: Scenery["falling"]; /** The last reading of the chosen town. */ weather: Weather | null }

const KEY = "vmc:weather";
const keyOf = (town: Town) => `${town.lat},${town.lon}`;

/** The last reading, kept so the app opens under the right sky. */
let last: { town: string; weather: Weather } | null = load();
let showing: Showing = { scene: "forest", falling: null, weather: null };
const listeners = new Set<() => void>();

function load(): typeof last {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { town?: unknown; weather?: unknown } | null;
    return typeof saved?.town === "string" ? { town: saved.town, weather: WeatherSchema.parse(saved.weather) } : null;
  } catch {
    return null;
  }
}

function apply(systemDark: boolean): void {
  const look = snapshot();
  const weather = look.town && last?.town === keyOf(look.town) ? last.weather : null;
  const sky = sceneryOf(weather);
  const scene = sceneOfLook(look, { systemDark, weather: sky.place });
  const falling = look.theme === "weather" ? sky.falling : null;
  const { dark, base, card, ink, soft, accent, onAccent, main, onMain } = PALETTES[scene];
  const { dataset, style } = document.documentElement;
  if (window.api.seeThrough) dataset.through = "";
  dataset.scene = scene;
  dataset.mode = dark ? "dark" : "light";
  const colours = { "--color-background": base, "--color-card": card, "--color-foreground": ink, "--color-muted-foreground": soft, "--color-primary": accent, "--color-primary-foreground": onAccent, "--main": main, "--on-main": onMain };
  for (const [name, value] of Object.entries(colours)) style.setProperty(name, value);
  if (showing.scene === scene && showing.falling === falling && showing.weather === weather) return;
  showing = { scene, falling, weather };
  listeners.forEach((listener) => listener());
}

/** Keeps <html> in the colours of the scene; index.css makes the rest from them. Each window does it for itself. */
export function followTheme(): void {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const paint = () => apply(system.matches);
  let asking = "";
  const read = async () => {
    const { theme, town } = snapshot();
    if (theme !== "weather" || !town) return;
    const key = keyOf(town);
    if (asking === key || (last?.town === key && Date.now() - last.weather.at < WEATHER_EVERY_MS)) return;
    asking = key;
    const weather = await window.api.getWeather(town).catch(() => null);
    asking = "";
    if (weather) {
      last = { town: key, weather };
      try { localStorage.setItem(KEY, JSON.stringify(last)); } catch { /* It is asked again next time. */ }
      paint();
    }
    // The town can have changed while this one was asked.
    const now = snapshot().town;
    if (now && keyOf(now) !== key) void read();
  };
  paint();
  void read();
  subscribe(() => { paint(); void read(); });
  system.addEventListener("change", paint);
  // Sunrise and sunset come between two readings.
  setInterval(() => { paint(); void read(); }, 60_000);
}

const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useShowing = (): Showing => useSyncExternalStore(listen, () => showing);
