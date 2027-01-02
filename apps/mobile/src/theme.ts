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
  key: string;
  /** The same button where there's no panel around it: the notification. Solid. */
  loneKey: string; warning: string; danger: string;
}

/** `amount` of one colour over another. */
function over(under: string, colour: string, amount: number): string {
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(part(under, i) + (part(colour, i) - part(under, i)) * amount).toString(16).padStart(2, "0")).join("")}`;
}

/** The colours of a scene, as on the desktop. */
export function paperOf(scene: SceneId): Paper {
  const { dark, base, card, ink, soft, accent, main, onMain } = PALETTES[scene];
  return {
    dark, base, card, sheet: `${card}ee`, line: `${ink}24`, text: ink, textSoft: soft, accent, main, onMain, key: `${ink}${dark ? "24" : "17"}`, loneKey: dark ? over(card, ink, 0.16) : card,
    ...(dark ? { warning: "#f3cb7d", danger: "#ffb9ab" } : { warning: "#79500a", danger: "#9b2f1d" }),
  };
}

/** Behind the white words of a button that can't be undone. */
export const DANGER = "#9b3d2c";

/** Each phone's own typeface, by weight. */
export const font = { regular: "400", medium: "500", semibold: "600", bold: "700" } as const;

export type Scene = "on" | "night" | "fog" | "dawn";
/** The place says the state before the words do: whether there's light in the cabin. The widget has a picture for each. */
export const sceneOf = (state: State): Scene => (state === "on" || state === "leaving" ? "on" : state === "asleep" || state === "off" ? "night" : state === "waking" || state === "restarting" ? "dawn" : "fog");
