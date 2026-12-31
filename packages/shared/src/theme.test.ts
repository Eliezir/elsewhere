import { expect, it } from "vitest";
import { firstLook, LookSchema } from "./theme";

it("keeps light on a phone that was already paired, and follows a new one", () => {
  expect(firstLook(true)).toEqual({ mode: "light", theme: "forest" });
  expect(firstLook(false)).toEqual({ mode: "system", theme: "forest" });
});

it("reads what it knows and replaces the rest", () => {
  expect(LookSchema.parse({ mode: "dark", theme: "granite" })).toEqual({ mode: "dark", theme: "granite" });
  expect(LookSchema.parse({ mode: "sepia", theme: "coast" })).toEqual({ mode: "light", theme: "coast" });
});
