import { expect, it } from "vitest";
import { isDark } from "./theme";

it("asks the computer only when the mode is System", () => {
  expect([isDark("light", true), isDark("dark", false)]).toEqual([false, true]);
  expect([isDark("system", true), isDark("system", false)]).toEqual([true, false]);
});
