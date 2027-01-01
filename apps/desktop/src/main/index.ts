import { getNativeWorkModeDiagnostic, runNativeWorkModeWatch } from "./services/workModeHostNative";
import { stopAllForwards } from "./services/forwards";
import { startDiskWatch, stopDiskWatch } from "./services/diskWatch";
import { appMenu } from "./appMenu";
import { trayMenu } from "./trayMenu";
import { startForwardLoop, stopForwardLoop } from "./services/forwardLoop";
import { startVersionCheck, stopVersionCheck } from "./services/newVersion";
import { startHomeHelper, stopHomeHelper } from "./services/homeHelper";
import { installNotifications } from "./services/notifications";
import { getLinkStatus, linkTooltip, onLinkChange } from "./services/link";
import { getPrefs, hidesFromDock, keepsRunningInBackground, loadPrefs, onPrefsChange } from "./services/prefs";
import { join } from "node:path";
import { app, BrowserWindow, Menu, nativeImage, nativeTheme, Tray } from "electron";
import { IPC, PALETTES, type LinkStatus } from "@vmc/shared";
import { runScreenshotDebug } from "./debug";
import { registerIpc } from "./ipc";
import { createMainWindow, createPopover, paintWindows, togglePopover } from "./windows";


const userDataPath = app.getPath("userData");
app.setName("Elsewhere");
app.setPath("userData", userDataPath);

const screenshotPath = process.env.VMC_DEBUG_SCREENSHOT;
const debugView = process.env.VMC_DEBUG_VIEW ?? "main";

let mainWindow: BrowserWindow | null = null;
let beforeRgbQuit: (() => Promise<void> | null) | null = null;
let rgbQuitPending = false;

function sendSection(window: BrowserWindow, section: string | undefined): void {
  if (section === undefined) return;
  const send = () => window.webContents.send(IPC.navigate, section);
  if (window.webContents.isLoading()) window.webContents.once("did-finish-load", send);
  else send();
}

function applyDock(): void {
  if (process.platform !== "darwin" || screenshotPath !== undefined) return;
  if (hidesFromDock(getPrefs())) {
    app.dock?.hide();
    return;
  }
  const windowOpen = mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.isVisible();
  if (windowOpen || !keepsRunningInBackground(getPrefs())) void app.dock?.show();
  else app.dock?.hide();
}

function showMainWindow(section?: string): void {
  if (process.platform === "darwin" && screenshotPath === undefined && !hidesFromDock(getPrefs())) void app.dock?.show();
  if (mainWindow === null || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow(screenshotPath !== undefined, getPrefs().scene);
    mainWindow.on("closed", () => {
      mainWindow = null;
      applyDock();
    });
    sendSection(mainWindow, section);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  sendSection(mainWindow, section);
}

/** Windows has no menu to show it in, and its default one stays. */
function syncAppMenu(): void {
  if (process.platform !== "darwin") return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(appMenu({
    staysInMenuBar: keepsRunningInBackground(getPrefs()),
    settings: () => showMainWindow("settings"),
    putAway: () => {
      if (mainWindow !== null && !mainWindow.isDestroyed()) mainWindow.close();
      applyDock();
    },
  })));
}

/** On the Mac the icon also shows whether the PC answers or needs an approval. */
function trayImage(state: LinkStatus["state"]): Electron.NativeImage {
  if (process.platform !== "darwin") return nativeImage.createFromPath(join(app.getAppPath(), "resources/icon.png")).resize({ width: 16, height: 16, quality: "best" });
  const image = nativeImage.createFromPath(join(app.getAppPath(), `resources/tray${state === "offline" ? "Offline" : state === "approval" ? "Alert" : ""}Template.png`));
  image.setTemplateImage(true);
  return image;
}

let tray: Tray | null = null;

/** Menus, previews and the see-through window match what's on screen. Only Clear on "System" needs to hear the computer's own setting. */
function syncNativeTheme(): void {
  const { theme, mode, scene } = getPrefs();
  nativeTheme.themeSource = theme === "clear" && mode === "system" ? "system" : PALETTES[scene].dark ? "dark" : "light";
}

function syncTray(popover: BrowserWindow): void {
  const wanted = getPrefs().showInMenuBar || screenshotPath !== undefined;
  if (!wanted) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (tray !== null) return;
  const created = new Tray(trayImage(getLinkStatus().state));
  created.setToolTip(linkTooltip(getLinkStatus()));
  created.on("click", () => togglePopover(popover, created.getBounds()));
  created.on("right-click", () =>
    created.popUpContextMenu(
      Menu.buildFromTemplate(trayMenu(getPrefs().features, showMainWindow, () => app.quit())),
    ),
  );
  tray = created;
}

void app.whenReady().then(async () => {
  if (process.argv.includes("--work-mode-watch")) {
    runNativeWorkModeWatch(userDataPath, (line) => { process.stdout.write(line + "\n"); }, () => app.exit());
    return;
  }
  if (process.argv.includes("--work-mode-diagnostic")) {
    const report = await getNativeWorkModeDiagnostic(userDataPath).catch(() => ({ status: "unavailable" }));
    process.stdout.write(JSON.stringify(report) + "\n", () => app.exit());
    return;
  }

  await loadPrefs();
  syncNativeTheme();
  syncAppMenu();
  app.dock?.setIcon(nativeImage.createFromPath(join(app.getAppPath(), "resources/icon.png")));
  beforeRgbQuit = registerIpc({ openMainWindow: showMainWindow });
  installNotifications((section) => showMainWindow(section));
  startForwardLoop();
  startDiskWatch();
  startVersionCheck();
  void startHomeHelper();
  const popover = createPopover(getPrefs().scene);
  syncTray(popover);
  onLinkChange((status) => {
    tray?.setToolTip(linkTooltip(status));
    tray?.setImage(trayImage(status.state));
  });
  onPrefsChange(() => {
    syncNativeTheme();
    paintWindows(mainWindow, popover, getPrefs().scene);
    syncTray(popover);
    syncAppMenu();
    applyDock();
    if (hidesFromDock(getPrefs()) && mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.isVisible()) mainWindow.show();
  });
  const debuggingPopover = screenshotPath !== undefined && debugView === "popover";
  if (debuggingPopover) popover.removeAllListeners("blur");
  else if (startedHidden()) applyDock();
  else showMainWindow();

  const target = debuggingPopover ? popover : mainWindow;
  if (screenshotPath && target) runScreenshotDebug(target, screenshotPath);
});

function startedHidden(): boolean {
  if (screenshotPath !== undefined || !keepsRunningInBackground(getPrefs())) return false;
  return process.argv.includes("--hidden") || (process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin);
}

app.on("activate", () => {
  if (mainWindow === null || mainWindow.isDestroyed() || !mainWindow.isVisible()) showMainWindow();
});
app.on("window-all-closed", () => undefined);
app.on("before-quit", (event) => {
  if (rgbQuitPending) {
    event.preventDefault();
    return;
  }
  const finishingRgb = beforeRgbQuit?.();
  beforeRgbQuit = null;
  if (finishingRgb) {
    event.preventDefault();
    rgbQuitPending = true;
    void finishingRgb.finally(() => { rgbQuitPending = false; app.quit(); });
    return;
  }
  stopForwardLoop();
  stopDiskWatch();
  stopVersionCheck();
  stopHomeHelper();
  stopAllForwards();
});
