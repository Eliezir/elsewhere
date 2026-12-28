import { sceneOf, type Scene } from "./theme";
import type { Memory, State } from "./state";
import { agentCount, clock, duration, leaving } from "./words";

export type Category = "pc_on" | "pc_asleep" | "pc_asleep_alexa" | "pc_ask_sleep" | "pc_ask_shutdown";
/** Says what the notification's drawing shows. Read by `modules/pc-card` on Android. The buttons follow the order of the category's. */
export interface Card {
  scene: Scene;
  title: string;
  /** Closed. Empty when the project icons take its place. */
  text: string;
  /** Opened. */
  detail: string;
  time?: string;
  projects?: { letter: string; hue: number; icon: string | null }[];
  /** Labels when closed and when opened. */
  short?: string[];
  buttons?: string[];
  danger?: boolean;
}
export interface Shown { card: Card; category?: Category; sticky?: boolean }

/** The same colour the desktop app gives a project without an icon. */
export function hueOf(name: string): number {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) % 360;
  return hash;
}

export const letterOf = (name: string): string => (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? "?").toUpperCase();

/** `picture` gives the file of an icon this phone already has. */
const tiles = (memory: Memory, picture: (icon: string) => string | null): Card["projects"] =>
  memory.projects.map(({ name, icon }) => ({ letter: letterOf(name), hue: hueOf(name), icon: icon && picture(icon) }));

export function cardOf(state: State, memory: Memory, at: number, canWake: boolean, picture: (icon: string) => string | null): Shown {
  const name = memory.name ?? "Your PC";
  const going = leaving(state, memory);
  const plain = (title: string, text: string): Card => ({ scene: sceneOf(state), title, text, detail: text });
  if (going) return { card: plain(`${name}: ${going.toLowerCase()}`, "Windows is on it.") };
  if (state === "waking") return { card: plain(`Waking ${name}`, "Waiting for it to answer") };
  if (state !== "on") {
    const woke = state !== "not-woken";
    return { card: { ...plain(woke ? `${name} is asleep` : `${name} didn't wake`, woke ? (memory.sent ? `Since ${clock(memory.sent.at, at)}` : "") : "It didn't answer in 2 minutes"), short: ["Wake"], buttons: ["Wake"] }, category: canWake ? "pc_asleep" : "pc_asleep_alexa" };
  }
  const uptime = memory.upSince === null ? null : duration((at - memory.upSince) / 1000);
  const free = memory.freeGb === null ? null : `${Math.round(memory.freeGb)} GB free`;
  const quiet = memory.quietSince === null ? null : `Agents quiet for ${duration((at - memory.quietSince) / 1000)}`;
  const line = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");
  const buttons = { short: ["Sleep"], buttons: ["Sleep", "Shut down"], time: clock(at, at) };
  const card: Card = memory.agents > 0
    ? { scene: "on", title: `${agentCount(memory.agents)} working`, text: "", detail: line(uptime && `${name} on for ${uptime}`, free), projects: tiles(memory, picture), ...buttons }
    : { scene: "on", title: `${name} is on`, text: quiet ?? line(uptime && `For ${uptime}`, free), detail: quiet ?? line(uptime && `For ${uptime}`, free), ...buttons };
  return { card, category: "pc_on", sticky: true };
}

/** Asked before a shutdown, and before anything that would interrupt work. `reason` is what the PC says is still running. */
export function questionCard(action: "sleep" | "shutdown", reason: string | null, memory: Memory, picture: (icon: string) => string | null): Shown {
  const name = memory.name ?? "your PC";
  const sleep = action === "sleep";
  const cuts = memory.agents > 0;
  const build = reason?.includes("build") ? " and a build or test" : "";
  return {
    category: sleep ? "pc_ask_sleep" : "pc_ask_shutdown",
    card: {
      scene: "on", title: sleep ? `Put ${name} to sleep?` : `Shut down ${name}?`, danger: true,
      text: cuts ? `${agentCount(memory.agents)} working` : reason ? "It's still busy" : "Windows warns you first",
      detail: cuts ? `It cuts off ${agentCount(memory.agents)}${build}` : reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : "Windows warns for 30 seconds first",
      projects: cuts ? tiles(memory, picture) : undefined,
      short: [sleep ? "Sleep" : "Shut down"], buttons: [sleep ? "Sleep anyway" : "Shut down", "Cancel"],
    },
  };
}
