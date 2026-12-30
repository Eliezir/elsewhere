import { expect, it, vi } from "vitest";
import { createVersionCheck, isNewer } from "./newVersionCheck";

it("compares versions as numbers", () => {
  expect([["v0.10.0", "0.9.9"], ["1.0.0", "0.9.0"], ["0.7.1", "0.7.0"]].map(([a, b]) => isNewer(a!, b!))).toEqual([true, true, true]);
  expect([["0.7.0", "0.7.0"], ["0.6.9", "0.7.0"], ["v0.8.0-beta", "0.7.0"], ["", "0.7.0"], ["0.8.0/../..", "0.7.0"]].map(([a, b]) => isNewer(a!, b!))).toEqual([false, false, false, false, false]);
});

it("tells about a new release once, and keeps it for Settings", async () => {
  let told = "";
  const tell = vi.fn(async (version: string) => { told = version; });
  const make = (current: string, answer: unknown) => createVersionCheck({ current: () => current, load: async () => answer, told: async () => told, tell });
  const check = make("0.7.0", { tag_name: "v0.8.0" });
  expect(check.found()).toBeNull();
  await check.look();
  await check.look();
  expect(tell.mock.calls).toEqual([["0.8.0", "0.7.0"]]);
  expect(check.found()).toEqual({ version: "0.8.0", url: "https://github.com/Eliezir/elsewhere/releases/tag/v0.8.0" });
  for (const [current, answer] of [["0.0.0", { tag_name: "v0.8.0" }], ["0.8.0", { tag_name: "v0.8.0" }], ["0.7.0", null], ["0.7.0", { tag_name: 8 }]] as const) {
    const other = make(current, answer);
    await other.look();
    expect(other.found()).toBeNull();
  }
  expect(tell).toHaveBeenCalledOnce();
});
