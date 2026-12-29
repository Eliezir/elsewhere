import type { ShutdownStatus } from "@vmc/shared";

const WAITS = { agent: "Waiting for an agent to finish.", build: "Waiting for a build or test.", load: "Waiting for WSL to go quiet." } as const;

/** Why a PC that shuts down when everything finishes is still on. */
export function waitsText({ state, secondsLeft, waitsFor, idleMinutes, idleForMinutes }: Pick<ShutdownStatus, "state" | "secondsLeft" | "waitsFor" | "idleMinutes" | "idleForMinutes">): string {
  if (state === "counting-down") return `Everything has finished. Shuts down in ${secondsLeft ?? 0} s.`;
  if (waitsFor) return WAITS[waitsFor];
  return `Nothing is running. About ${Math.max(1, (idleMinutes ?? 0) - (idleForMinutes ?? 0))} min left.`;
}
