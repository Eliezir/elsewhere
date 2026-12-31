import { z } from "zod";

export const MODES = [
  { id: "system", name: "System" },
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
] as const;

/** `frame` is the dark colour around the pages, which the desktop windows start with. `swatch` is its accent, to choose by. */
export const THEMES = [
  { id: "forest", name: "Forest", frame: "#10392f", swatch: "#14664c" },
  { id: "coast", name: "Coast", frame: "#123a4d", swatch: "#1b5f80" },
  { id: "canyon", name: "Canyon", frame: "#4b2a1c", swatch: "#854a22" },
  { id: "granite", name: "Granite", frame: "#2c3338", swatch: "#3f4d57" },
] as const;

export type Mode = (typeof MODES)[number]["id"];
export type ThemeId = (typeof THEMES)[number]["id"];

/** Settings saved before there were themes have neither, and stay as they looked. */
export const LookSchema = z.object({
  mode: z.enum(MODES.map(({ id }) => id)).catch("light"),
  theme: z.enum(THEMES.map(({ id }) => id)).catch("forest"),
});
export type Look = z.infer<typeof LookSchema>;

/** How it looks for someone new. */
export const NEW_LOOK: Look = { mode: "system", theme: "forest" };

/** The phone kept nothing about its look before there were themes, so a pairing tells who used it already. */
export const firstLook = (paired: boolean): Look => (paired ? LookSchema.parse({}) : NEW_LOOK);

export const frameOf = (theme: ThemeId): string => THEMES.find(({ id }) => id === theme)?.frame ?? THEMES[0].frame;
