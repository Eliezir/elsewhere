import type { PhoneStatus } from "@vmc/shared/phone";
import type { Memory, State } from "./state";

const HOLDS: Record<string, string> = {
  "not-work": "the PC isn't in Work mode", "in-use": "someone is using it", screen: "an app keeps the screen on", "windows-busy": "Windows is busy",
  agent: "an agent is working", build: "a build or test is running", "wsl-busy": "WSL is busy", unknown: "the activity check isn't complete yet",
};

export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

/** An agent that wrote something in the last two minutes counts as working. */
export const isWorking = (idleSeconds: number) => idleSeconds < 120;

export function agentText(idleSeconds: number): string {
  return isWorking(idleSeconds) ? "Working now" : `Quiet for ${duration(idleSeconds)}`;
}

/** What the PC will do by itself, in one sentence. */
export function idleText({ idle, sleep }: Pick<PhoneStatus, "idle" | "sleep">): string {
  const verb = idle.action === "sleep" ? "Sleeps" : "Shuts down";
  if (idle.state === "counting-down") return `${verb} in ${idle.secondsLeft ?? 0} s`;
  if (idle.state === "watching") return `${verb} after ${idle.idleMinutes ?? "a few"} min with WSL idle`;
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

export const HEADLINE: Record<State, string> = {
  on: "On.", asleep: "Asleep.", off: "Off.", restarting: "Restarting.", waking: "Waking up.", "not-woken": "Didn't wake.",
  "no-answer": "No answer.", "tailscale-off": "Tailscale is off.", "no-internet": "No internet.", problem: "Can't connect.",
};

const LEAVING = { sleep: "Going to sleep", shutdown: "Shutting down", restart: "Restarting" } as const;
/** The PC took a power action from this phone and is still answering. */
export const leaving = (state: State, memory: Memory): string | null => (state === "on" && memory.sent ? LEAVING[memory.sent.action] : null);

const agents = (working: string[]) => (working.length > 1 ? `${working.length} agents working` : working.length === 1 ? "agent working" : null);

/** One short line for the widget. */
export function shortText(state: State, memory: Memory, now = Date.now()): string {
  const since = memory.sent ? `Since ${clock(memory.sent.at, now)}` : "";
  switch (state) {
    case "on": return leaving(state, memory) ?? ([memory.upSince ? `For ${duration((now - memory.upSince) / 1000)}` : null, agents(memory.working)].filter(Boolean).join(" · ") || "Nothing running");
    case "asleep": case "off": return since;
    case "restarting": return "Back in a few minutes";
    case "waking": return "Waiting for the PC";
    case "tailscale-off": return "Turn it on to reach the PC";
    case "no-internet": return "This phone is offline";
    case "problem": return "Open the app";
    default: return memory.seenAt ? `Last seen ${clock(memory.seenAt, now)}` : "Not seen yet";
  }
}
