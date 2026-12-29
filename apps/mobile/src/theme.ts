import type { State } from "./state";

/** Same palette as the desktop app. */
export const color = {
  background: "#021f13", card: "#fffefa", line: "#d9e2d8",
  text: "#142f27", textSoft: "#546b61", accent: "#14664c", mint: "#abe8ba",
  warning: "#79500a", danger: "#9b3d2c", dangerText: "#ffb9ab", amber: "#ffca6b",
  onDark: "#ffffff", onDarkSoft: "#ffffffdb", key: "#ffffff1f", edge: "#ffffff24",
} as const;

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
