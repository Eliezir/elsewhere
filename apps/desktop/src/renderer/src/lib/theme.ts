import type { Look, Mode } from "@vmc/shared";
import { snapshot, subscribe } from "./settings";

export function isDark(mode: Mode, systemDark: boolean): boolean {
  return mode === "dark" || (mode === "system" && systemDark);
}

function paint({ mode, theme }: Look, systemDark: boolean): void {
  const { dataset } = document.documentElement;
  dataset.theme = theme;
  dataset.mode = isDark(mode, systemDark) ? "dark" : "light";
}

/** Keeps <html> on the chosen theme, whose colours are in index.css. Each window does it for itself. */
export function followTheme(): void {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => paint(snapshot(), system.matches);
  apply();
  subscribe(apply);
  system.addEventListener("change", apply);
}
