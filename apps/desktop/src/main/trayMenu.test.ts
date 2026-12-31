import { expect, it, vi } from "vitest";
import { ALL_FEATURES } from "@vmc/shared";
import { trayMenu } from "./trayMenu";

it("limits tray shortcuts to navigation and quitting the app", () => {
  const open = vi.fn();
  const quit = vi.fn();
  const menu = trayMenu(ALL_FEATURES, open, quit);
  expect(menu.map(item => item.label)).toEqual(["Open Elsewhere", "Open Dev Preview", "Review storage", "Settings…", undefined, "Quit Elsewhere"]);
  for (const item of menu) item.click?.(null!, undefined, null!);
  expect(open.mock.calls.flat()).toEqual(["overview", "devPreview", "storage", "settings"]);
  expect(quit).toHaveBeenCalledOnce();
  const fewer = trayMenu({ ...ALL_FEATURES, devPreview: false, cleanup: false }, open, quit);
  expect(fewer.map(item => item.label)).toEqual(["Open Elsewhere", "Settings…", undefined, "Quit Elsewhere"]);
});
