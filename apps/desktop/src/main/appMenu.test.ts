import type { MenuItemConstructorOptions } from "electron";
import { expect, it, vi } from "vitest";
import { appMenu } from "./appMenu";

const keys = (staysInMenuBar: boolean) => (appMenu({ staysInMenuBar, settings: vi.fn(), putAway: vi.fn() })[0]?.submenu as MenuItemConstructorOptions[])
  .flatMap(({ label, accelerator, role }) => (accelerator?.toString().includes("Q") ? [`${accelerator} ${label} ${role ?? "own"}`] : []));

it("keeps ⌘Q for the menu bar only while Elsewhere stays there, and always has a real quit", () => {
  expect(keys(true)).toEqual(["Command+Q Keep Running in Menu Bar own", "Option+Command+Q Quit Elsewhere quit"]);
  expect(keys(false)).toEqual(["Command+Q Quit Elsewhere quit"]);
});
