import { expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: class {}, screen: {} }));
const { fitPopover } = await import("./windows");

it("grows the menu bar window away from the tray and keeps it on screen", () => {
  const area = { x: 0, y: 25, width: 1440, height: 875 };
  expect(fitPopover({ x: 900, y: 29, width: 372, height: 420 }, 600, area)).toEqual({ x: 900, y: 29, width: 372, height: 600 });
  expect(fitPopover({ x: 900, y: 29, width: 372, height: 420 }, 5000, area).height).toBe(859);
  // Windows taskbar at the bottom: the lower edge stays put.
  const low = fitPopover({ x: 900, y: 470, width: 372, height: 420 }, 300, { ...area, y: 0, height: 900 });
  expect(low.y + low.height).toBe(890);
});
