import { sceneOf } from "./theme";
import { leavesAt, secondsLeft, type Memory, type State } from "./state";
import { agentCount, clock, duration, leavingText, STAYED } from "./words";

export type Category = "pc_on" | "pc_on_lights" | "pc_finish" | "pc_finish_lights" | "pc_leaving" | "pc_asleep" | "pc_asleep_alexa" | "pc_tailscale" | "pc_ask_sleep" | "pc_ask_shutdown" | "pc_ask_shutdown_finish";
/** Says what the notification's drawing shows. Read by `modules/pc-card` on Android. The buttons follow the order of the category's. */
export interface Card {
  /** Whether there's light in the cabin. */
  lit: boolean;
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
  /** The first button goes straight to Tailscale instead of to this app. */
  tap?: "tailscale";
  /** Draws a bar: how far along it is from 0 to 1, or "busy" for one that only moves. */
  progress?: number | "busy";
  /** The clock in the text counts down to this moment by itself, also while the app sleeps. */
  until?: number;
  /** Takes the card down after this long, in case nothing is left running to do it. */
  expiresIn?: number;
}
/** The chosen theme, for the drawing. */
export interface CardLook {
  /** What the app's own pictures are called on this phone. Null in Clear. */
  picture: string | null;
  base: string; ink: string; main: string; onMain: string; key: string; danger: string; onDanger: string; bar: string;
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

const TITLES = { sleep: (name: string) => `Putting ${name} to sleep`, shutdown: (name: string) => `Shutting down ${name}`, restart: (name: string) => `Restarting ${name}` } as const;
/** Longer than any of these takes. */
const EXPIRES_MS = 3 * 60_000;

/** Shown the moment a button is tapped, before anything answered. */
export function busyCard(doing: "sleep" | "shutdown" | "wake" | "keep" | "finish" | "lights" | "tailscale", memory: Memory): Shown {
  const name = memory.name ?? "your PC";
  const title = doing === "wake" ? `Waking ${name}` : doing === "keep" ? `Keeping ${name} on` : doing === "finish" ? "Shut down when finished" : doing === "lights" ? "Switching the lights" : doing === "tailscale" ? "Turning Tailscale on" : TITLES[doing](name);
  const text = doing === "wake" ? "Sending the wake request" : doing === "tailscale" ? `To reach ${name}` : `Asking ${name}`;
  return { card: { lit: doing !== "wake" && doing !== "tailscale", title, text, detail: text, progress: "busy", expiresIn: EXPIRES_MS } };
}

export function cardOf(state: State, memory: Memory, at: number, canWake: boolean, picture: (icon: string) => string | null): Shown {
  const name = memory.name ?? "Your PC";
  const plain = (title: string, text: string): Card => ({ lit: sceneOf(state) === "on", title, text, detail: text });
  if (state === "leaving" && memory.sent) {
    const { sent } = memory;
    const left = sent.action === "sleep" ? 0 : secondsLeft(sent, at);
    const keep = left > 1 && memory.canCancel;
    return {
      category: keep ? "pc_leaving" : undefined,
      card: {
        ...plain(TITLES[sent.action](name), leavingText(sent, at)), expiresIn: left > 0 ? leavesAt(sent) - at + 3_000 : EXPIRES_MS,
        ...(left > 0 ? { progress: (at - sent.at) / (leavesAt(sent) - sent.at), until: leavesAt(sent) } : { progress: "busy" }),
        ...(keep && { short: ["Keep it on"], buttons: ["Keep it on"] }),
      },
    };
  }
  if (state === "restarting") return { card: { ...plain(TITLES.restart(name), "Waiting for it to come back"), progress: "busy", expiresIn: EXPIRES_MS } };
  if (state === "waking") return { card: { ...plain(`Waking ${name}`, "Waiting for it to answer"), progress: "busy", expiresIn: EXPIRES_MS } };
  if (state === "off") return { card: { ...plain(`${name} is off`, memory.sent ? `Since ${clock(memory.sent.at, at)}` : "When everything finished"), short: ["Turn on"], buttons: ["Turn on"] }, category: canWake ? "pc_asleep" : "pc_asleep_alexa" };
  if (state === "tailscale-off") return { card: { ...plain("Tailscale is off", `Turn it on to reach ${memory.name ?? "your PC"}`), short: ["Turn it on"], buttons: ["Turn it on"], tap: "tailscale" }, category: "pc_tailscale" };
  if (state !== "on") {
    const woke = state !== "not-woken";
    return { card: { ...plain(woke ? `${name} is asleep` : `${name} didn't wake`, woke ? (memory.sent ? `Since ${clock(memory.sent.at, at)}` : "") : "It didn't answer in 3 minutes"), short: ["Wake"], buttons: ["Wake"] }, category: canWake ? "pc_asleep" : "pc_asleep_alexa" };
  }
  if (memory.stayed) return { card: { ...plain(`${name} is still on`, STAYED[memory.stayed.action]), short: ["Sleep"], buttons: ["Sleep", "Shut down"] }, category: "pc_on", sticky: true };
  const uptime = memory.upSince === null ? null : duration((at - memory.upSince) / 1000);
  const finish = memory.finish ? "Shuts down when finished" : null;
  const free = memory.freeGb === null ? null : `${Math.round(memory.freeGb)} GB free`;
  const quiet = memory.quietSince === null ? null : `Agents quiet for ${duration((at - memory.quietSince) / 1000)}`;
  const line = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");
  const buttons = { short: ["Sleep"], buttons: ["Sleep", memory.finish ? "Keep it on" : "Shut down", ...(memory.lights ? ["Lights"] : [])], time: clock(at, at) };
  const card: Card = memory.agents > 0
    ? { lit: true, title: `${agentCount(memory.agents)} working`, text: "", detail: finish ?? line(uptime && `${name} on for ${uptime}`, free), projects: tiles(memory, picture), ...buttons }
    : { lit: true, title: `${name} is on`, text: finish ?? quiet ?? line(uptime && `For ${uptime}`, free), detail: finish ?? quiet ?? line(uptime && `For ${uptime}`, free), ...buttons };
  return { card, category: `${memory.finish ? "pc_finish" : "pc_on"}${memory.lights ? "_lights" : ""}`, sticky: true };
}

/** Asked before a shutdown, and before anything that would interrupt work. `reason` is what the PC says is still running. */
export function questionCard(action: "sleep" | "shutdown", reason: string | null, memory: Memory, picture: (icon: string) => string | null): Shown {
  const name = memory.name ?? "your PC";
  const sleep = action === "sleep";
  const cuts = memory.agents > 0;
  const finish = !sleep && memory.canFinish;
  const build = reason?.includes("build") ? " and a build or test" : "";
  return {
    category: sleep ? "pc_ask_sleep" : finish ? "pc_ask_shutdown_finish" : "pc_ask_shutdown",
    card: {
      lit: true, title: sleep ? `Put ${name} to sleep?` : `Shut down ${name}?`, danger: true,
      text: cuts ? `${agentCount(memory.agents)} working` : reason ? "It's still busy" : "Windows warns you first",
      detail: cuts ? `It cuts off ${agentCount(memory.agents)}${build}` : reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : "Windows warns for 30 seconds first",
      projects: cuts ? tiles(memory, picture) : undefined,
      short: [sleep ? "Sleep" : "Shut down"], buttons: [sleep ? "Sleep anyway" : "Shut down", ...(finish ? ["When finished"] : []), "Cancel"],
    },
  };
}
