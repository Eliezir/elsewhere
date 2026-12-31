import type { ThemeId } from "@vmc/shared/theme";
import type { State } from "./state";

/** What lies on the landscape. It looks the same in every theme. */
export const color = {
  background: "#021f13", light: "#fffefa", ink: "#142f27", mint: "#abe8ba",
  danger: "#9b3d2c", dangerText: "#ffb9ab", amber: "#ffca6b",
  onDark: "#ffffff", onDarkSoft: "#ffffffdb", key: "#ffffff1f", edge: "#ffffff24",
} as const;

export interface Paper { card: string; line: string; text: string; textSoft: string; accent: string; warning: string }

/** The cards of each theme, with the colours of the desktop app. `fill` takes white text in both modes, and `tint` is for icons on it. Screens get theirs from `usePaper`. */
export const papers: Record<ThemeId, { fill: string; tint: string; light: Paper; dark: Paper }> = {
  forest: {
    fill: "#14664c", tint: "#abe8ba",
    light: { card: "#fffefa", line: "#d9e2d8", text: "#142f27", textSoft: "#546b61", accent: "#14664c", warning: "#79500a" },
    dark: { card: "#1a2d26", line: "#2e463c", text: "#e7f0ea", textSoft: "#aabdb3", accent: "#8ed3ae", warning: "#f3cb7d" },
  },
  coast: {
    fill: "#1b5f80", tint: "#a5dcf0",
    light: { card: "#fffefa", line: "#d4e1e8", text: "#142d37", textSoft: "#526973", accent: "#1b5f80", warning: "#79500a" },
    dark: { card: "#192b33", line: "#2c444e", text: "#e5eff4", textSoft: "#a8bbc5", accent: "#8ccbe6", warning: "#f3cb7d" },
  },
  canyon: {
    fill: "#854a22", tint: "#f6c58e",
    light: { card: "#fffefa", line: "#e9dcd5", text: "#382417", textSoft: "#756054", accent: "#854a22", warning: "#79500a" },
    dark: { card: "#34241b", line: "#503b2e", text: "#f5ebe6", textSoft: "#c6b3a9", accent: "#eeb68a", warning: "#f3cb7d" },
  },
  granite: {
    fill: "#3f4d57", tint: "#d3dde3",
    light: { card: "#fffefa", line: "#dcdfe2", text: "#252a2e", textSoft: "#61666a", accent: "#3f4d57", warning: "#79500a" },
    dark: { card: "#25292c", line: "#3c4145", text: "#ebeeef", textSoft: "#b4b8bc", accent: "#bccbd5", warning: "#f3cb7d" },
  },
};

export const font = { regular: "Figtree_400Regular", medium: "Figtree_500Medium", semibold: "Figtree_600SemiBold", bold: "Figtree_700Bold", extrabold: "Figtree_800ExtraBold" } as const;

export type Scene = "on" | "night" | "fog" | "dawn";
/** The landscape says the state before the words do. */
export const sceneOf = (state: State): Scene => (state === "on" || state === "leaving" ? "on" : state === "asleep" || state === "off" ? "night" : state === "waking" || state === "restarting" ? "dawn" : "fog");

/** `base` continues the bottom edge of the picture. */
export const scenes = {
  on: { base: "#021f13", dock: "#0d2a24f7" },
  night: { base: "#081522", dock: "#132536f7" },
  fog: { base: "#071521", dock: "#132536f7" },
  dawn: { base: "#041b19", dock: "#0d2a24f7" },
} as const satisfies Record<Scene, { base: string; dock: string }>;
