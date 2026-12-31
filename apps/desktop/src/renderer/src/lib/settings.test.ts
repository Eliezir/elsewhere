import { ALL_FEATURES } from "@vmc/shared";
import { expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./settings";

it("greets only someone new", () => {
  expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings(null).onboarded).toBe(false);
  // Saved by a version without the first steps: already set up, with everything still on.
  const old = parseSettings(JSON.stringify({ host: "studio-pc", user: "dev" }));
  expect(old).toMatchObject({ host: "studio-pc", onboarded: true, features: ALL_FEATURES });
  // Closed halfway through the first steps.
  expect(parseSettings(JSON.stringify({ host: "studio-pc", onboarded: false })).onboarded).toBe(false);
});

it("keeps what is off, and turns on what it doesn't know about", () => {
  expect(parseSettings(JSON.stringify({ features: { lights: false } })).features).toEqual({ ...ALL_FEATURES, lights: false });
  expect(parseSettings(JSON.stringify({ features: "broken" })).features).toEqual(ALL_FEATURES);
  for (const broken of ["", "{", "null", "[]", "3"]) expect(parseSettings(broken).features).toEqual(ALL_FEATURES);
});
