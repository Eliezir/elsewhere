import { WORKING_SECONDS, type PhoneLights, type PhoneStatus } from "@vmc/shared/phone";
import { secondsLeft, type Action, type Memory, type State } from "./state";

const HOLDS: Record<string, string> = {
  "not-work": "the PC isn't in Work mode", "in-use": "someone is using it", screen: "an app keeps the screen on", "windows-busy": "Windows is busy",
  agent: "an agent is working", build: "a build or test is running", "wsl-busy": "WSL is busy", unknown: "the activity check isn't complete yet",
};

export const LIGHTS: Record<PhoneLights["state"], string> = {
  ready: "Tap to turn off",
  closed: "Open Elsewhere on Windows",
  none: "Needs a newer Elsewhere on Windows",
  "not-set-up": "Choose the profiles in Elsewhere on Windows",
  held: "Only in Work mode",
  failed: "OpenRGB didn't answer",
};

export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

/** "3.4 GB" */
export const size = (bytes: number): string => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);

/** "Used today", "Not used for 14 months" */
export function lastUsed(at: number | null, now = Date.now()): string {
  if (at === null) return "Last use unknown";
  const days = Math.floor((now - at) / 86_400_000);
  if (days < 1) return "Used in the last day";
  return `Not used for ${days === 1 ? "1 day" : days < 60 ? `${days} days` : days < 730 ? `${Math.floor(days / 30)} months` : `${Math.floor(days / 365)} years`}`;
}

export const isWorking = (idleSeconds: number) => idleSeconds < WORKING_SECONDS;

export function agentText(idleSeconds: number): string {
  return isWorking(idleSeconds) ? "Working now" : `Quiet for ${duration(idleSeconds)}`;
}

type Chats = NonNullable<PhoneStatus["agents"][number]["chats"]>;
export const chatText = (state: Chats[number]["state"]): string => ({ working: "Working", waiting: "Waiting for your answer", quiet: "Not working now" })[state];
export const waitingFirst = (chats: Chats): Chats => [...chats].sort((a, b) => Number(b.state === "waiting") - Number(a.state === "waiting"));

/** "Claude is working in atlas-fix", or without the folder when it's the project itself. */
export function agentLine({ tool, project, repo, working, idleSeconds, chats = [] }: PhoneStatus["agents"][number]): string {
  const name = tool === "claude" ? "Claude" : "Codex";
  const place = repo && repo !== project ? ` in ${project}` : "";
  const asking = chats.filter(({ state }) => state === "waiting").length;
  if (asking > 0) return `${asking > 1 ? `${asking} chats wait` : `${name} waits`} for your answer${place}`;
  if (!isWorking(idleSeconds)) return `${name} · ${agentText(idleSeconds)}${place}`;
  return working && working > 1 ? `${working} ${name} agents${place}` : `${name} is working${place}`;
}

/** "atlas · 12 min · 2 more questions", under the question itself. */
export function askLine({ project, title, more, at }: PhoneStatus["asks"][number], now = Date.now()): string {
  return [project || title, duration((now - at) / 1000), more > 0 ? `${more} more ${more === 1 ? "question" : "questions"}` : null].filter(Boolean).join(" · ");
}

/** Windows' own automatic sleep, which the phone only shows. Null when it's off. */
export const windowsSleep = (sleep: PhoneStatus["sleep"]): string | null => (sleep?.mode === "sleep" ? `Windows puts it to sleep after ${waitOf(sleep.idleMinutes)}` : null);

/** Set to go one time, once everything finishes. */
export const finishes = (idle: PhoneStatus["idle"]): boolean => idle.state !== "off" && idle.once === true;

/** Why it's still on. */
export function waitsText({ state, waitsFor, idleMinutes, idleForMinutes }: PhoneStatus["idle"]): string {
  if (state === "counting-down") return "Shutting down in a moment";
  if (waitsFor) return { agent: "Waiting for an agent to finish", build: "Waiting for a build or test", load: "Waiting for WSL to go quiet" }[waitsFor];
  return `Nothing is running. About ${Math.max(1, (idleMinutes ?? 0) - (idleForMinutes ?? 0))} min left`;
}

/** What the PC will do by itself, in one sentence. */
export function idleText({ idle, sleep }: Pick<PhoneStatus, "idle" | "sleep">): string {
  const verb = idle.action === "sleep" ? "Sleeps" : "Shuts down";
  if (idle.state === "counting-down") return `${verb} in ${idle.secondsLeft ?? 0} s`;
  if (finishes(idle)) return `${verb} when everything finishes`;
  if (idle.state === "watching") return `${verb} after ${waitOf(idle.idleMinutes)} with WSL idle`;
  if (!sleep || sleep.mode === "off") return "Stays on until you change it";
  if (sleep.phase === "countdown") return "Goes to sleep in under a minute";
  if (sleep.hold) return `Awake: ${HOLDS[sleep.hold] ?? "it's busy"}`;
  const minutes = Math.max(1, Math.ceil((sleep.sleepInMs ?? 0) / 60_000));
  return sleep.mode === "log" ? "Idle. Automatic sleep is only logging" : `Idle. Sleeps in about ${minutes} min`;
}

/** "21:41" today, "Dec 26, 21:41" before that. */
export function clock(at: number, now = Date.now()): string {
  const [day, today] = [new Date(at), new Date(now)];
  const time = day.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return day.toDateString() === today.toDateString() ? time : `${day.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

const HEADLINE: Record<Exclude<State, "leaving">, string> = {
  on: "On.", asleep: "Asleep.", off: "Off.", restarting: "Restarting.", waking: "Waking up.", "not-woken": "Didn't wake.",
  "no-answer": "No answer.", "tailscale-off": "Tailscale is off.", "no-internet": "No internet.", problem: "Can't connect.",
};

const LEAVING = { sleep: "Going to sleep", shutdown: "Shutting down", restart: "Restarting" } as const;
export const leaving = (action: Action): string => LEAVING[action];
export const headline = (state: State, { sent }: Pick<Memory, "sent">): string => (state === "leaving" ? `${leaving(sent?.action ?? "shutdown")}.` : HEADLINE[state]);

/** "0:24" */
export const countdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What the PC is doing about it now. */
export function leavingText(sent: NonNullable<Memory["sent"]>, now: number): string {
  if (sent.action === "sleep") return "Windows is saving its place";
  const left = secondsLeft(sent, now);
  return left > 0 ? `In ${left} s` : "Closing Windows";
}

export const STAYED = { sleep: "It didn't go to sleep", shutdown: "It didn't shut down", restart: "It didn't restart" } as const;
/** The PC took the action and is still on long after. */
export const stayedText = (action: Action): string => `${STAYED[action]}. Something on the PC stopped it`;

/** "3 agents" */
export const agentCount = (count: number) => `${count} ${count === 1 ? "agent" : "agents"}`;

/** One short line for the widget. */
export function shortText(state: State, memory: Memory, now = Date.now()): string {
  const since = memory.sent ? `Since ${clock(memory.sent.at, now)}` : "";
  switch (state) {
    case "leaving": return memory.sent && memory.sent.action !== "sleep" ? "Within a minute" : "Everything stays open";
    case "on": return memory.stayed ? STAYED[memory.stayed.action] : memory.finish ? "Shuts down when finished" : ([memory.upSince ? `For ${duration((now - memory.upSince) / 1000)}` : null, memory.agents ? `${agentCount(memory.agents)} working` : null].filter(Boolean).join(" · ") || "Nothing running");
    case "asleep": case "off": return since;
    case "restarting": return "Back in a few minutes";
    case "waking": return "Waiting for the PC";
    case "tailscale-off": return "Turn it on to reach the PC";
    case "no-internet": return "This phone is offline";
    case "problem": return "Open the app";
    default: return memory.seenAt ? `Last seen ${clock(memory.seenAt, now)}` : "Not seen yet";
  }
}

export function waitOf(minutes: number | null): string {
  if (minutes === null) return "a few minutes";
  if (minutes < 60 || minutes % 60 !== 0) return `${minutes} minutes`;
  return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
}
