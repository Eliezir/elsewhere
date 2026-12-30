import { expect, it } from "vitest";
import { EMPTY, type State } from "./state";
import { tileOf } from "./tile";

const memory = { ...EMPTY, name: "adt-pc" };
const tap = (state: State, canWake = true) => tileOf(state, memory, canWake).action;

it("puts the PC to sleep only while it's known to be on, and wakes it otherwise", () => {
  expect(tileOf("on", memory, true)).toEqual({ label: "adt-pc", detail: "On", on: true, action: "SLEEP" });
  expect((["asleep", "off", "not-woken", "no-answer"] as const).map((state) => tap(state))).toEqual(["WAKE", "WAKE", "WAKE", "WAKE"]);
  expect((["leaving", "waking", "restarting", "no-internet"] as const).map((state) => tap(state))).toEqual(["CHECK", "CHECK", "CHECK", "CHECK"]);
});

it("opens what's missing", () => {
  expect([tap("asleep", false), tap("tailscale-off"), tap("problem"), tileOf(null, EMPTY, true).action]).toEqual(["SET_UP_WAKE", "TAILSCALE", "OPEN", "OPEN"]);
  expect(tileOf("leaving", { ...memory, sent: { action: "shutdown", at: 0 } }, true).detail).toBe("Shutting down");
});
