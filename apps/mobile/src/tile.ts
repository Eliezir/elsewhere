import type { Memory, State } from "./state";
import { leaving } from "./words";

/** What a tap on the quick settings tile does. The last three open something, the others run without a screen (`onTile` in `notification.ts`). */
export type TileAction = "SLEEP" | "WAKE" | "CHECK" | "TAILSCALE" | "SET_UP_WAKE" | "OPEN";
export interface Tile { label: string; detail: string; /** Lit. */ on: boolean; action: TileAction }

const DETAIL: Record<Exclude<State, "leaving">, string> = {
  on: "On", asleep: "Asleep", off: "Off", restarting: "Restarting", waking: "Waking up", "not-woken": "Didn't wake", "no-answer": "No answer",
  "tailscale-off": "Tailscale is off", "no-internet": "No internet", problem: "Can't connect",
};

/** One tap for sleep and wake. Shutting down isn't here: a tile has no room to ask first. */
export function tileOf(state: State | null, { name, sent }: Pick<Memory, "name" | "sent">, canWake: boolean): Tile {
  if (state === null) return { label: "PC", detail: "Not paired", on: false, action: "OPEN" };
  const wake = canWake ? "WAKE" : "SET_UP_WAKE";
  const actions: Partial<Record<State, TileAction>> = { on: "SLEEP", asleep: wake, off: wake, "not-woken": wake, "no-answer": wake, "tailscale-off": "TAILSCALE", problem: "OPEN" };
  return { label: name ?? "PC", detail: state === "leaving" ? leaving(sent?.action ?? "sleep") : DETAIL[state], on: state === "on", action: actions[state] ?? "CHECK" };
}
