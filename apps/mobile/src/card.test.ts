import { expect, it } from "vitest";
import { cardOf, questionCard } from "./card";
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

it("offers one button after sleep and none while something is under way", () => {
  const sent = { action: "sleep" as const, at: now };
  expect(show("asleep", { sent })).toMatchObject({ card: { scene: "night", title: "PC is asleep", text: `Since ${clock(now, now)}`, buttons: ["Wake"] }, category: "pc_asleep" });
  expect(show("asleep", { sent }, false).category).toBe("pc_asleep_alexa");
  expect(show("not-woken")).toMatchObject({ card: { scene: "fog", title: "PC didn't wake" }, category: "pc_asleep" });
  for (const shown of [show("waking"), show("on", { sent })]) expect([shown.category, shown.card.buttons, shown.card.projects]).toEqual([undefined, undefined, undefined]);
});

it("asks before cutting work off", () => {
  expect(questionCard("sleep", "an agent wrote something in the last 10 minutes, a build or test is running", memory, picture)).toMatchObject({ category: "pc_ask_sleep", card: { danger: true, title: "Put PC to sleep?", text: "3 agents working", detail: "It cuts off 3 agents and a build or test", buttons: ["Sleep anyway", "Cancel"] } });
  expect(questionCard("sleep", "the machine is under load", { ...memory, agents: 0 }, picture).card).toMatchObject({ text: "It's still busy", detail: "The machine is under load", projects: undefined });
  expect(questionCard("shutdown", null, { ...memory, agents: 0 }, picture)).toMatchObject({ category: "pc_ask_shutdown", card: { detail: "Windows warns for 30 seconds first", buttons: ["Shut down", "Cancel"] } });
});
