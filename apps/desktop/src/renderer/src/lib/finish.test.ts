import { expect, it } from "vitest";
import { waitsText } from "./finish";

it("says why the PC is still on", () => {
  const idle = { state: "watching", secondsLeft: null, waitsFor: null, idleMinutes: 10, idleForMinutes: 3 } as const;
  expect(waitsText({ ...idle, waitsFor: "agent" })).toBe("Waiting for an agent to finish.");
  expect(waitsText(idle)).toBe("Nothing is running. About 7 min left.");
  expect(waitsText({ ...idle, idleForMinutes: 11 })).toBe("Nothing is running. About 1 min left.");
  expect(waitsText({ ...idle, state: "counting-down", secondsLeft: 42 })).toBe("Everything has finished. Shuts down in 42 s.");
});
