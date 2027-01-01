import { expect, it } from "vitest";
import { LookSchema, NEW_LOOK, PALETTES, sceneOfLook } from "./theme";

const around = { systemDark: true, weather: "rain" } as const;

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

it("reads what it knows and replaces the rest", () => {
  expect(LookSchema.parse({ mode: "dark", theme: "lake" })).toEqual({ mode: "dark", theme: "lake" });
  expect(LookSchema.parse({ mode: "sepia", theme: "granite" })).toEqual(NEW_LOOK);
  expect(LookSchema.parse({})).toEqual(NEW_LOOK);
});

it("shows light or dark only in Clear, and the sky's place in Weather", () => {
  expect(sceneOfLook({ mode: "light", theme: "snow" }, around)).toBe("snow");
  expect(sceneOfLook({ mode: "system", theme: "clear" }, around)).toBe("clear-dark");
  expect(sceneOfLook({ mode: "light", theme: "clear" }, around)).toBe("clear-light");
  expect(sceneOfLook({ mode: "system", theme: "clear" }, { ...around, systemDark: false })).toBe("clear-light");
  expect(sceneOfLook({ mode: "light", theme: "weather" }, around)).toBe("rain");
});

it("keeps the text readable in every scene", () => {
  for (const [id, { base, card, ink, soft, accent, onAccent, main, onMain }] of Object.entries(PALETTES)) {
    for (const ground of [base, card]) for (const text of [ink, soft, accent]) expect(contrast(text, ground), `${id} ${text} on ${ground}`).toBeGreaterThan(4.5);
    expect(contrast(onAccent, accent), id).toBeGreaterThan(4.5);
    expect(contrast(onMain, main), id).toBeGreaterThan(4.5);
  }
});
