import type { Features } from "@vmc/shared";

export const NAV_ITEMS = [
  { id: "overview", label: "Home" },
  { id: "devPreview", label: "Dev Preview" },
  { id: "storage", label: "Cleanup" },
  { id: "settings", label: "Settings" },
] as const;

export type NavId = (typeof NAV_ITEMS)[number]["id"];
/** Everywhere a button, the menu bar or a notification can lead. "update" is a panel over the current page, "tour" points at the parts of Home. */
export type Destination = NavId | "update" | "tour";

export function isNavId(value: string): value is NavId {
  return NAV_ITEMS.some((item) => item.id === value);
}

export function visibleNav(features: Features): (typeof NAV_ITEMS)[number][] {
  return NAV_ITEMS.filter(({ id }) => (id !== "devPreview" || features.devPreview) && (id !== "storage" || features.cleanup));
}
