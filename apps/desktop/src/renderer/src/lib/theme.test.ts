import { expect, it, vi } from "vitest";

it("paints the page, and follows a change of theme at once", async () => {
  const style = new Map<string, string>();
  const html = { dataset: {} as Record<string, string>, style: { setProperty: (name: string, value: string) => style.set(name, value) } };
  const saved = new Map([["vmc:settings", JSON.stringify({ theme: "clear", mode: "system" })]]);
  vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) });
  vi.stubGlobal("document", { documentElement: html });
  let hear = () => {};
  const system = { matches: true, addEventListener: (_: string, listener: () => void) => { hear = listener; } };
  vi.stubGlobal("window", { location: { hash: "" }, matchMedia: () => system, api: {} });
  vi.useFakeTimers();
  const { followTheme } = await import("./theme");
  followTheme();
  expect(html.dataset).toEqual({ scene: "clear-dark", mode: "dark" });
  system.matches = false;
  hear();
  expect(html.dataset).toEqual({ scene: "clear-light", mode: "light" });
  expect(style.get("--color-foreground")).toBe("#1a2420");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
