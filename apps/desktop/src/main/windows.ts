import { BrowserWindow, screen, type BrowserWindowConstructorOptions, type Rectangle } from "electron";
import { join } from "node:path";
import { MAIN_WINDOW_SIZE, POPOVER_SIZE } from "./config";

export type View = "main" | "popover";

const SHARED_PREFERENCES: BrowserWindowConstructorOptions["webPreferences"] = {
  preload: join(__dirname, "../preload/index.cjs"),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

function loadView(window: BrowserWindow, view: View): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const hash = view === "popover" ? "/popover" : "/";
  const search = process.env.VMC_DEBUG_QUERY ?? "";
  if (devUrl) {
    void window.loadURL(`${devUrl}${search ? `?${search}` : ""}#${hash}`);
  } else {
    const query = Object.fromEntries(new URLSearchParams(search));
    void window.loadFile(join(__dirname, "../renderer/index.html"), { hash, query });
  }
}

const IS_MAC = process.platform === "darwin";

export function createMainWindow(opaque: boolean): BrowserWindow {
  const window = new BrowserWindow({
    ...MAIN_WINDOW_SIZE,
    minWidth: 860,
    minHeight: 600,
    show: false,
    titleBarStyle: IS_MAC ? "hiddenInset" : "hidden",
    ...(IS_MAC ? { trafficLightPosition: { x: 22, y: 31 } } : { titleBarOverlay: { color: "#10392f", symbolColor: "#d8cffb", height: 52 } }),
    backgroundColor: opaque || !IS_MAC ? "#10392f" : "#00000000",
    vibrancy: opaque || !IS_MAC ? undefined : "under-window",
    visualEffectState: "active",
    webPreferences: SHARED_PREFERENCES,
  });
  window.once("ready-to-show", () => window.show());
  loadView(window, "main");
  return window;
}

export function createPopover(): BrowserWindow {
  const popover = new BrowserWindow({
    ...POPOVER_SIZE,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: IS_MAC,
    backgroundColor: IS_MAC ? undefined : "#10392f",
    hasShadow: true,
    vibrancy: IS_MAC ? "popover" : undefined,
    visualEffectState: "active",
    webPreferences: SHARED_PREFERENCES,
  });
  popover.on("blur", () => popover.hide());
  popover.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.key !== "Escape") return;
    event.preventDefault();
    popover.hide();
  });
  loadView(popover, "popover");
  return popover;
}

const MIN_HEIGHT = 160;

/** Grows away from the tray: down from the macOS menu bar, up from the Windows taskbar. */
export function fitPopover(bounds: Rectangle, height: number, area: Rectangle): Rectangle {
  const next = Math.round(Math.max(MIN_HEIGHT, Math.min(height, area.height - 16)));
  const above = bounds.y + bounds.height / 2 > area.y + area.height / 2;
  return { ...bounds, height: next, y: above ? bounds.y + bounds.height - next : bounds.y };
}

export function resizePopover(popover: BrowserWindow, height: number): void {
  const bounds = popover.getBounds();
  popover.setBounds(fitPopover(bounds, height, screen.getDisplayMatching(bounds).workArea), false);
}

export function togglePopover(popover: BrowserWindow, trayBounds: Rectangle): void {
  if (popover.isVisible()) {
    popover.hide();
    return;
  }
  const display = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y });
  const { width } = popover.getBounds();
  const centered = Math.round(trayBounds.x + trayBounds.width / 2 - width / 2);
  const maxX = display.workArea.x + display.workArea.width - width - 8;
  const x = Math.max(display.workArea.x + 8, Math.min(centered, maxX));
  const { height } = popover.getBounds();
  const below = trayBounds.y + trayBounds.height + 4;
  const y = below + height > display.workArea.y + display.workArea.height ? Math.max(display.workArea.y, trayBounds.y - height - 4) : below;
  popover.setPosition(x, y, false);
  popover.show();
  popover.focus();
}
