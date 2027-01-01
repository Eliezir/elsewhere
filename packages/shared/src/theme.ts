import { z } from "zod";

export const MODES = [
  { id: "system", name: "System" },
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
] as const;

/** Clear has no picture and can be light or dark. Weather picks one of the places by what the sky is doing. */
export const THEMES = [
  { id: "forest", name: "Forest" },
  { id: "lake", name: "Lake" },
  { id: "meadow", name: "Meadow" },
  { id: "snow", name: "Snow" },
  { id: "clear", name: "Clear" },
  { id: "weather", name: "Weather" },
] as const;

export type Mode = (typeof MODES)[number]["id"];
export type ThemeId = (typeof THEMES)[number]["id"];

/** A setting from a theme that's gone starts over as Forest. `mode` only matters to Clear. */
export const LookSchema = z.object({
  mode: z.enum(MODES.map(({ id }) => id)).catch("system"),
  theme: z.enum(THEMES.map(({ id }) => id)).catch("forest"),
});
export type Look = z.infer<typeof LookSchema>;

/** How it looks for someone new. */
export const NEW_LOOK: Look = { mode: "system", theme: "forest" };

/** Places with a picture. Both apps keep them in `assets/scenery`, with the cabin's light on and off. */
export const PLACES = ["forest", "lake", "meadow", "snow", "night", "clouds", "fog", "rain", "snowday"] as const;
export type Place = (typeof PLACES)[number];
export const SceneIdSchema = z.enum([...PLACES, "clear-light", "clear-dark"]);
/** What is on screen: a place, or Clear in one of its modes. */
export type SceneId = z.infer<typeof SceneIdSchema>;

export interface Palette {
  /** Decides which status colours fit, and whether the words on the picture are white. */
  dark: boolean;
  /** Solid ground: dialogs, the menu bar panel, and the window before the picture is there. */
  base: string;
  /** Cards on a phone, solid enough to read without blurring what's behind. */
  card: string;
  ink: string;
  /** Second line of text. */
  soft: string;
  /** Icons, links and switches. */
  accent: string;
  onAccent: string;
  /** The one main button. */
  main: string;
  onMain: string;
}

/** Every colour of both apps starts here. `theme.test.ts` keeps the text readable. */
export const PALETTES: Record<SceneId, Palette> = {
  forest: { dark: true, base: "#0b261c", card: "#103025", ink: "#f5f7f6", soft: "#cfe0d6", accent: "#ffb454", onAccent: "#2b1a00", main: "#ffb454", onMain: "#2b1a00" },
  snow: { dark: true, base: "#0f1d3b", card: "#142549", ink: "#f5f7fb", soft: "#cdd8ea", accent: "#ffc86b", onAccent: "#14203a", main: "#f8ecd0", onMain: "#14203a" },
  night: { dark: true, base: "#0a2633", card: "#0f3040", ink: "#f4f8fa", soft: "#c6d9e2", accent: "#f3cf94", onAccent: "#0a2633", main: "#f3dcb4", onMain: "#0a2633" },
  rain: { dark: true, base: "#1a272c", card: "#223137", ink: "#f3f6f7", soft: "#ccd6d9", accent: "#f0b45c", onAccent: "#241600", main: "#f0b45c", onMain: "#241600" },
  lake: { dark: false, base: "#eef6f6", card: "#f8fcfb", ink: "#12343b", soft: "#2f4d53", accent: "#0e5f68", onAccent: "#ffffff", main: "#0e5f68", onMain: "#ffffff" },
  meadow: { dark: false, base: "#f8f7e6", card: "#fdfcf1", ink: "#24401a", soft: "#435b36", accent: "#33661f", onAccent: "#ffffff", main: "#33661f", onMain: "#ffffff" },
  clouds: { dark: false, base: "#eff2f1", card: "#f8faf9", ink: "#25302f", soft: "#475452", accent: "#35594f", onAccent: "#ffffff", main: "#35594f", onMain: "#ffffff" },
  fog: { dark: false, base: "#eff2f1", card: "#f9fbfa", ink: "#27312f", soft: "#4a5755", accent: "#3c5b54", onAccent: "#ffffff", main: "#3c5b54", onMain: "#ffffff" },
  snowday: { dark: false, base: "#f1f6fc", card: "#fbfdff", ink: "#1b3350", soft: "#3c5470", accent: "#2a5f96", onAccent: "#ffffff", main: "#2a5f96", onMain: "#ffffff" },
  "clear-light": { dark: false, base: "#f1f4f5", card: "#ffffff", ink: "#1a2420", soft: "#4a5651", accent: "#14664c", onAccent: "#ffffff", main: "#14664c", onMain: "#ffffff" },
  "clear-dark": { dark: true, base: "#181c20", card: "#22272c", ink: "#f5f7f6", soft: "#ccd3d6", accent: "#8ed3ae", onAccent: "#0c2a1e", main: "#8ed3ae", onMain: "#0c2a1e" },
};

/** The scene of a look. `weather` is the place that fits the sky now. */
export function sceneOfLook({ mode, theme }: Look, { systemDark, weather }: { systemDark: boolean; weather: Place }): SceneId {
  if (theme === "weather") return weather;
  if (theme !== "clear") return theme;
  return mode === "dark" || (mode === "system" && systemDark) ? "clear-dark" : "clear-light";
}
