import { PALETTES, type SceneId } from "@vmc/shared/theme";
import { expect, it } from "vitest";
import { paperOf } from "./theme";

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

it.each(Object.keys(PALETTES) as SceneId[])("keeps every text on a card readable in %s", (scene) => {
  const { card, base, text, textSoft, accent, warning, danger, main, onMain, loneKey } = paperOf(scene);
  for (const ink of [text, textSoft, accent, warning, danger]) expect(contrast(ink, card)).toBeGreaterThan(4.5);
  for (const ink of [text, textSoft]) expect(contrast(ink, base)).toBeGreaterThan(4.5);
  expect(contrast(onMain, main)).toBeGreaterThan(4.5);
  expect(contrast(text, loneKey)).toBeGreaterThan(4.5);
});
