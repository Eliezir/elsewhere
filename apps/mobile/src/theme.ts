import { PALETTES, type SceneId } from "@vmc/shared/theme";
import type { State } from "./state";

/** Under everything while the app opens. It continues the splash screen. */
export const SPLASH = "#021f13";

export interface Paper {
  dark: boolean; base: string;
  /** Cards and panels. A little of the picture comes through. */
  sheet: string;
  /** The same colour, solid: for what is drawn on an accent. */
  card: string;
  line: string; text: string; textSoft: string; accent: string; main: string; onMain: string;
  /** The other buttons, on a card or on the picture. */
  key: string; warning: string; danger: string;
}

/** The colours of a scene, as on the desktop. */
export function paperOf(scene: SceneId): Paper {
  const { dark, base, card, ink, soft, accent, main, onMain } = PALETTES[scene];
  return {
    dark, base, card, sheet: `${card}ee`, line: `${ink}24`, text: ink, textSoft: soft, accent, main, onMain, key: `${ink}${dark ? "24" : "17"}`,
    ...(dark ? { warning: "#f3cb7d", danger: "#ffb9ab" } : { warning: "#79500a", danger: "#9b2f1d" }),
  };
}

/** Each phone's own typeface, by weight. */
export const font = { regular: "400", medium: "500", semibold: "600", bold: "700" } as const;

export type Scene = "on" | "night" | "fog" | "dawn";
/** The place says the state before the words do: whether there's light in the cabin. The widget has a picture for each. */
export const sceneOf = (state: State): Scene => (state === "on" || state === "leaving" ? "on" : state === "asleep" || state === "off" ? "night" : state === "waking" || state === "restarting" ? "dawn" : "fog");
