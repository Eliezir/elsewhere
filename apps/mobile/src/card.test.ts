import { expect, it } from "vitest";
import { busyCard, cardOf, questionCard } from "./card";
import { EMPTY, type Memory, type State } from "./state";
import { clock } from "./words";

const now = new Date(2026, 11, 27, 23, 41).getTime();
const memory: Memory = { ...EMPTY, name: "PC", upSince: now - 4 * 3_600_000, freeGb: 11.2, agents: 3, working: ["fix"], projects: [{ name: "atlas", icon: "a1" }, { name: "2-notes", icon: null }, { name: "éden", icon: "gone" }] };
const picture = (icon: string) => (icon === "a1" ? "/files/a1.png" : null);
const show = (state: State, change: Partial<Memory> = {}, canWake = true) => cardOf(state, { ...memory, ...change }, now, canWake, picture);

it("counts the agents and shows their projects, never a name", () => {
  const { card, category, sticky } = show("on");
  expect(card).toMatchObject({ scene: "on", title: "3 agents working", text: "", detail: "PC on for 4 h · 11 GB free", time: clock(now, now), short: ["Sleep"], buttons: ["Sleep", "Shut down"] });
  expect(card.projects).toEqual([{ letter: "A", hue: expect.any(Number) as number, icon: "/files/a1.png" }, { letter: "2", hue: expect.any(Number) as number, icon: null }, { letter: "É", hue: expect.any(Number) as number, icon: null }]);
  expect(JSON.stringify(card)).not.toMatch(/atlas|notes|fix/);
  expect([category, sticky]).toEqual(["pc_on", true]);
  expect(show("on", { agents: 1 }).card.title).toBe("1 agent working");
});

it("says how long it has been quiet", () => {
  expect(show("on", { agents: 0, projects: [], quietSince: now - 720_000 }).card).toMatchObject({ title: "PC is on", text: "Agents quiet for 12 min" });
  expect(show("on", { agents: 0, projects: [] }).card).toMatchObject({ title: "PC is on", text: "For 4 h · 11 GB free" });
  expect(show("on", { agents: 0, projects: [], upSince: null, freeGb: null, name: null }).card).toMatchObject({ title: "Your PC is on", text: "" });
});

it("says it will shut down when everything finishes, and that it did", () => {
  expect(show("on", { finish: true }).card).toMatchObject({ title: "3 agents working", detail: "Shuts down when finished" });
  expect(show("on", { finish: true, agents: 0, projects: [], quietSince: now - 720_000 }).card).toMatchObject({ title: "PC is on", text: "Shuts down when finished" });
  expect(show("on", { finish: true })).toMatchObject({ category: "pc_finish", card: { buttons: ["Sleep", "Keep it on"] } });
  expect(show("on", { finish: true, lights: true })).toMatchObject({ category: "pc_finish_lights", card: { buttons: ["Sleep", "Keep it on", "Lights"] } });
  expect(show("on", { lights: true })).toMatchObject({ category: "pc_on_lights", card: { buttons: ["Sleep", "Shut down", "Lights"] } });
  expect(questionCard("shutdown", null, { ...memory, canFinish: true }, picture)).toMatchObject({ category: "pc_ask_shutdown_finish", card: { buttons: ["Shut down", "When finished", "Cancel"] } });
  expect(show("off", { finish: true }).card).toMatchObject({ title: "PC is off", text: "When everything finished", buttons: ["Turn on"] });
});

it("counts down with a way back, then waits for Windows", () => {
  const sent = { action: "shutdown" as const, at: now - 11_000 };
  const warning = show("leaving", { sent, canCancel: true });
  expect(warning).toMatchObject({ category: "pc_leaving", card: { title: "Shutting down PC", text: "In 22 s", until: now + 22_000, short: ["Keep it on"], buttons: ["Keep it on"] } });
  expect(warning.card.progress).toBeCloseTo(1 / 3);
  // An older server can't stop it.
  expect(show("leaving", { sent })).toMatchObject({ category: undefined, card: { text: "In 22 s" } });
  const closing = show("leaving", { sent: { ...sent, at: now - 40_000 }, canCancel: true });
  expect(closing).toMatchObject({ category: undefined, card: { text: "Closing Windows", progress: "busy" } });
  expect(closing.card.until).toBeUndefined();
  expect(show("leaving", { sent: { action: "sleep", at: now }, canCancel: true })).toMatchObject({ category: undefined, card: { title: "Putting PC to sleep", progress: "busy" } });
  expect(show("off", { sent })).toMatchObject({ category: "pc_asleep", card: { scene: "night", title: "PC is off", buttons: ["Turn on"] } });
  expect(show("on", { stayed: { action: "shutdown", at: now } })).toMatchObject({ category: "pc_on", card: { title: "PC is still on", text: "It didn't shut down" } });
});

it("answers a tap before the PC does", () => {
  expect(busyCard("shutdown", memory)).toMatchObject({ card: { title: "Shutting down PC", text: "Asking PC", progress: "busy" } });
  expect(busyCard("wake", memory).card).toMatchObject({ scene: "dawn", title: "Waking PC", text: "Sending the wake request" });
  expect(busyCard("keep", memory)).toEqual({ card: expect.not.objectContaining({ buttons: expect.anything() }) as unknown });
});

it("offers one button after sleep and none while something is under way", () => {
  const sent = { action: "sleep" as const, at: now };
  expect(show("asleep", { sent })).toMatchObject({ card: { scene: "night", title: "PC is asleep", text: `Since ${clock(now, now)}`, buttons: ["Wake"] }, category: "pc_asleep" });
  expect(show("asleep", { sent }, false).category).toBe("pc_asleep_alexa");
  expect(show("not-woken")).toMatchObject({ card: { scene: "fog", title: "PC didn't wake" }, category: "pc_asleep" });
  for (const shown of [show("waking"), show("restarting"), show("leaving", { sent })]) expect([shown.category, shown.card.buttons, shown.card.projects]).toEqual([undefined, undefined, undefined]);
});

it("offers to turn Tailscale on", () => {
  expect(show("tailscale-off")).toEqual({ category: "pc_tailscale", card: { scene: "fog", title: "Tailscale is off", text: "Turn it on to reach PC", detail: "Turn it on to reach PC", short: ["Turn it on"], buttons: ["Turn it on"], tap: "tailscale" } });
  expect(show("tailscale-off", { name: null }).card.text).toBe("Turn it on to reach your PC");
});

it("asks before cutting work off", () => {
  expect(questionCard("sleep", "an agent wrote something in the last 10 minutes, a build or test is running", memory, picture)).toMatchObject({ category: "pc_ask_sleep", card: { danger: true, title: "Put PC to sleep?", text: "3 agents working", detail: "It cuts off 3 agents and a build or test", buttons: ["Sleep anyway", "Cancel"] } });
  expect(questionCard("sleep", "the machine is under load", { ...memory, agents: 0 }, picture).card).toMatchObject({ text: "It's still busy", detail: "The machine is under load", projects: undefined });
  expect(questionCard("shutdown", null, { ...memory, agents: 0 }, picture)).toMatchObject({ category: "pc_ask_shutdown", card: { detail: "Windows warns for 30 seconds first", buttons: ["Shut down", "Cancel"] } });
});
