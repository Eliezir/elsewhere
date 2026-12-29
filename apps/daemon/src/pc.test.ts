import { expect, it } from "vitest";
import { changeIdle } from "./pc";

const answer = (stdout: string) => async () => ({ code: 0, stdout, stderr: "", approvalUrl: null });
const ON = "@@NOW 100\n@@ALIVE 1\nstate=watching\nidle_since=0\nidle_min=30\ngrace=60\nends=0\naction=sleep\n";

it("only says the idle choice changed when the PC confirms it", async () => {
  expect(await changeIdle("", true, answer(ON))).toEqual({ state: "watching", action: "sleep", idleMinutes: 30, secondsLeft: null, once: false, waitsFor: null, idleForMinutes: 0 });
  expect(await changeIdle("", false, answer("@@NOW 100\n@@ALIVE 0\n"))).toMatchObject({ state: "off" });
  await expect(changeIdle("", false, answer(""))).rejects.toThrow();
  await expect(changeIdle("", false, answer(ON))).rejects.toThrow();
  await expect(changeIdle("", true, answer("@@NOW 100\n@@ALIVE 0\n"))).rejects.toThrow();
});
