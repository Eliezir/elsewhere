import { stat } from "node:fs/promises";
import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell } from "electron";
import { TAILSCALE_APP } from "./config";
import { DeleteRequestSchema, AppPrefsSchema, ForwardConfigSchema, IPC, ShutdownArmSchema, HostAppInputSchema, LanMouseInputSchema, GamingInputSchema, PowerInputSchema, ShutdownTargetSchema, TwinSyncInputSchema, VmStorageInputSchema, PathsInputSchema, ToolOpenInputSchema, IconInputSchema, IconRepoSchema, PruneInputSchema, SizeInputSchema, MacInputSchema, MoveRequestSchema, TerminalInputSchema, VmInputSchema, VmTargetSchema, WakeInputSchema, RemoteT3InputSchema, type DeleteResult, type MoveResult } from "@vmc/shared";
import { runMove, writeMoveRecord, defaultRecordDir } from "./services/move/flow";
import { sshRemote } from "./services/move/remote";
import { isAllowedLoginUrl } from "./services/urls";
import { getTailscaleStatus } from "./services/tailscale";
import { connectTailscale, disconnectTailscale } from "./services/tailscaleControl";
import { openMacTerminal, openVmTerminal } from "./services/terminal";
import { getVmSnapshot } from "./services/vm";
import { compareTwins } from "./services/move/twin";
import { canWakeCurrentHost, getForwardRevision, getForwardConfig, refreshLink, setForwardConfig } from "./services/forwardLoop";
import { getLinkStatus } from "./services/link";
import { setPrefs } from "./services/prefs";
import { weeklyCleanup } from "./services/weeklyCleanup";
import { createLocalAppCache } from "./services/localAppCache";
import { getVmStorage } from "./services/vmStorage";
import { getMacStorage } from "./services/macStorage";
import { controlHostApp } from "./services/hostApp";
import { lanMouse } from "./services/lanMouse";
import { sendTestNotification } from "./services/notifications";
import { startGamingMode } from "./services/pcMode";
import { powerAction } from "./services/power";
import { registerNativeRgbClient, registerNativeRgbRelay } from "./services/rgbRemoteNative";
import { createNativeOpenRgbControl } from "./services/openRgb";
import { isTrustedAppMainFrame } from "./trustedAppFrame";
import { cleanWslCaches } from "./services/cacheCleanup";
import { createPcModeSelectionStore } from "./services/pcModeSelection";
import { nativeWorkModeReadiness } from "./services/workModeHostNative";
import { getIdleSleepPreview } from "./services/idleSleepPreview";
import { armShutdown, disarmShutdown, getShutdownStatus } from "./services/shutdown";
import { deleteWorktree, prune } from "./services/cleanup";
import { clearCustomIcon, getProjectIcons, saveCustomIcon } from "./services/projectIcon";
import { getT3Threads, getToolsInfo, openInTool } from "./services/tools";
import { sizeService } from "./services/sizes";
import { listMacWorktrees } from "./services/worktrees";
import { wakeHost } from "./services/wake";
import { checkWakeConnection } from "./services/wakeConnection";
import { DevPreviewRequestSchema, NpmMaintenanceInputSchema, ProjectDependencyScanInputSchema } from "@vmc/shared";
import { listDevPreviews, openDevPreview } from "./services/devPreview";
import { scanProjectDependencies } from "./services/projectDependencies";
import { confirmAndMaintainNpm, npmMaintenanceEnabled } from "./services/npmMaintenance";
import { openInRemoteT3 } from "./services/t3Remote";

export interface IpcActions {
  openMainWindow: (section?: string) => void;
}

let moving = false;

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(channel, payload);
}

export function registerIpc(actions: IpcActions) {
  ipcMain.handle(IPC.tailscaleStatus, (_event, name: unknown) => getTailscaleStatus(typeof name === "string" && /^[A-Za-z0-9-]{1,63}$/.test(name) ? name : undefined));
  ipcMain.handle(IPC.tailscaleConnect, () => connectTailscale());
  ipcMain.handle(IPC.tailscaleDisconnect, () => disconnectTailscale());
  ipcMain.handle(IPC.openApproval, async (_event, url: unknown) => {
    const status = getLinkStatus();
    if (!isTrustedAppMainFrame(_event) || status.state !== "approval" || status.approvalUrl !== url ||
      typeof url !== "string" || !isAllowedLoginUrl(url)) return false;
    await shell.openExternal(url);
    return true;
  });
  ipcMain.handle(IPC.npmMaintenanceEnabled, (event) =>
    isTrustedAppMainFrame(event) && npmMaintenanceEnabled(),
  );
  ipcMain.handle(IPC.confirmNpmMaintenance, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unavailable" };
    const owner = BrowserWindow.fromWebContents(event.sender);
    const parsed = NpmMaintenanceInputSchema.safeParse(input);
    if (!owner || !parsed.success) return { status: "unavailable" };
    const authorized = () => !owner.isDestroyed() && !event.sender.isDestroyed() && owner.isVisible() && isTrustedAppMainFrame(event);
    return confirmAndMaintainNpm(parsed.data, authorized, async (bytes) => {
      const { response } = await dialog.showMessageBox(owner, {
        type: "warning",
        title: "Verify the npm cache?",
        message: `Maintain the npm download cache on ${parsed.data.target.host}?`,
        detail: `The standard folder (~/.npm/_cacache) currently measures about ${bytes.toLocaleString()} bytes. npm may remove unneeded downloads and recover no space. Finish installs and related builds before continuing. Elsewhere checks for activity but cannot guarantee that another tool will not start using the cache. If you need that guarantee, cancel. This is not a full purge and does not remove project dependencies.`,
        buttons: ["Cancel", "Verify npm cache"],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
      });
      return response === 1;
    });
  });
  ipcMain.handle(IPC.scanDevPreviews, (event) => isTrustedAppMainFrame(event)
    ? listDevPreviews() : { status: "unavailable", message: "Open Dev Preview from the main window." });
  ipcMain.handle(IPC.openDevPreview, (event, input: unknown) => {
    const parsed = DevPreviewRequestSchema.safeParse(input);
    return isTrustedAppMainFrame(event) && parsed.success
      ? openDevPreview(parsed.data) : { status: "unavailable", message: "This preview is not available." };
  });
  ipcMain.handle(IPC.remoteT3Open, (_event, input: unknown) => openInRemoteT3(RemoteT3InputSchema.parse(input)));
  ipcMain.handle(IPC.wakeHost, (event, input: unknown) => {
    const { mac } = WakeInputSchema.parse(input);
    if (!isTrustedAppMainFrame(event) || !canWakeCurrentHost(mac)) {
      return { ok: false, sent: 0, error: "Verify this PC over SSH before requesting a local wake." };
    }
    return wakeHost(mac);
  });
  ipcMain.handle(IPC.checkWakeConnection, (event, input: unknown) => {
    const parsed = VmTargetSchema.safeParse(input);
    if (!isTrustedAppMainFrame(event) || !parsed.success) {
      return { status: "unconfirmed", message: "This SSH connection check is not available." };
    }
    const revision = getForwardRevision();
    return checkWakeConnection(parsed.data, () =>
      getForwardRevision() === revision ? getForwardConfig().target : null);
  });
  ipcMain.handle(IPC.openTailscale, async () => {
    const error = await shell.openPath(TAILSCALE_APP);
    return error === "" ? null : error;
  });
  ipcMain.handle(IPC.openMainWindow, (_event, section: unknown) => {
    actions.openMainWindow(typeof section === "string" ? section : undefined);
  });
  ipcMain.handle(IPC.macWorktrees, (_event, input: unknown) => listMacWorktrees(MacInputSchema.parse(input).repos));
  ipcMain.handle(IPC.vmSnapshot, (_event, input: unknown) => {
    const parsed = VmInputSchema.parse(input);
    return getVmSnapshot(parsed.target, parsed.repos);
  });
  ipcMain.handle(IPC.linkStatus, () => getLinkStatus());
  ipcMain.handle(IPC.linkRefresh, () => refreshLink());
  ipcMain.handle(IPC.appPrefs, (_event, input: unknown) => setPrefs(AppPrefsSchema.parse(input)));
  ipcMain.handle(IPC.forwardConfig, (_event, input: unknown) => setForwardConfig(ForwardConfigSchema.parse(input)));
  ipcMain.handle(IPC.scanProjectDependencies, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unavailable", message: "Open Cleanup from the main window." };
    const parsed = ProjectDependencyScanInputSchema.safeParse(input);
    return parsed.success
      ? scanProjectDependencies(parsed.data)
      : { status: "unavailable", message: "Use valid project paths of at most 384 characters." };
  });
  ipcMain.handle(IPC.cleanupPreview, (_event, input: unknown) => weeklyCleanup.manual(VmStorageInputSchema.parse(input).target));
  ipcMain.handle(IPC.cleanupCaches, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unavailable", reason: "Cleanup is only available from the Elsewhere window." };
    const ids = input && typeof input === "object" && "ids" in input && Array.isArray(input.ids) ? input.ids as unknown[] : [];
    return cleanWslCaches(VmStorageInputSchema.parse(input).target, ids);
  });
  ipcMain.handle(IPC.weeklyCleanupReview, (_event, input: unknown) => weeklyCleanup.read(VmStorageInputSchema.parse(input).target));
  const appCache = createLocalAppCache(process.platform, () => session.defaultSession);
  ipcMain.handle(IPC.localAppCacheSize, (event, input: unknown) =>
    input === undefined && isTrustedAppMainFrame(event) ? appCache.inspect() : { status: "unsupported" },
  );
  ipcMain.handle(IPC.clearLocalAppCache, (event, input: unknown) => {
    if (input !== undefined || !isTrustedAppMainFrame(event)) return { status: "unsupported" };
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner) return { status: "unsupported" };
    const authorized = () => !owner.isDestroyed() && !event.sender.isDestroyed() && owner.isVisible() && isTrustedAppMainFrame(event);
    return appCache.clear(async (bytes) => {
      const { response } = await dialog.showMessageBox(owner, {
        type: "warning",
        title: "Clear Elsewhere app cache?",
        message: "Clear Elsewhere’s web cache on this Windows PC?",
        detail: `Elsewhere’s HTTP cache currently uses about ${bytes.toLocaleString()} bytes. Cached resources are re-created as needed. This does not affect sign-ins, settings, downloads, other browsers, or WSL files.`,
        buttons: ["Cancel", "Clear app cache"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return response === 1;
    }, authorized);
  });
  ipcMain.handle(IPC.vmStorage, (_event, input: unknown) => getVmStorage(VmStorageInputSchema.parse(input).target));
  ipcMain.handle(IPC.power, (_event, input: unknown) => {
    const parsed = PowerInputSchema.parse(input);
    return powerAction(parsed.target, parsed.action, parsed.force === true);
  });
  ipcMain.handle(IPC.gamingMode, (_event, input: unknown) => {
    const parsed = GamingInputSchema.parse(input);
    return startGamingMode(parsed.target, parsed.force === true);
  });
  ipcMain.handle(IPC.notifyTest, () => sendTestNotification());
  ipcMain.handle(IPC.lanMouse, (_event, input: unknown) => lanMouse.control(LanMouseInputSchema.parse(input)));
  ipcMain.handle(IPC.hostApp, (_event, input: unknown) => {
    const parsed = HostAppInputSchema.parse(input);
    return controlHostApp(parsed.target, parsed.action);
  });
  ipcMain.handle(IPC.macStorage, () => getMacStorage());
  const pcMode = createPcModeSelectionStore(process.platform, app.getPath("userData"));
  const rgb = createNativeOpenRgbControl(process.platform, app.getPath("userData"));
  const rgbRelay = registerNativeRgbRelay(rgb, pcMode, app.getPath("userData"));
  const beforeRgbQuit = registerNativeRgbClient();
  ipcMain.handle(IPC.rgbStatus, (event) => isTrustedAppMainFrame(event) ? rgb.get() : { supported: false });
  ipcMain.handle(IPC.rgbChoose, (event, kind: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    const parent = BrowserWindow.fromWebContents(event.sender);
    if (!parent) return { status: "unsupported" };
    return rgb.choose(kind, async (target) => {
      const executable = target === "executable";
      const result = await dialog.showOpenDialog(parent, {
        title: executable ? "Choose your installed OpenRGB.exe" : `Choose your OpenRGB ${target} profile`,
        properties: ["openFile", "dontAddToRecent"],
        filters: [{ name: executable ? "OpenRGB application" : "OpenRGB profile", extensions: [executable ? "exe" : "orp"] }],
      });
      return result.canceled || !isTrustedAppMainFrame(event) ? null : result.filePaths[0] ?? null;
    }).then((result) => {
      if (result.status === "updated") rgbRelay.stop();
      return result;
    });
  });
  ipcMain.handle(IPC.rgbApply, (event, action: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    if (action === "off" || action === "restore") rgbRelay.holdManual();
    return rgb.apply(action, () => isTrustedAppMainFrame(event));
  });
  ipcMain.handle(IPC.rgbClear, (event) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    rgbRelay.stop();
    return rgb.clear();
  });
  ipcMain.handle(IPC.getPcModeSelection, () => pcMode.get());
  const checkWorkModeReadiness = nativeWorkModeReadiness(app.getPath("userData"));
  ipcMain.handle(IPC.checkWorkModeReadiness, (event) => isTrustedAppMainFrame(event)
    ? checkWorkModeReadiness() : { status: "unavailable" });
  ipcMain.handle(IPC.setPcModeSelection, (event, mode: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    rgbRelay.modeChanged();
    return pcMode.set(mode).finally(rgbRelay.modeChanged);
  });
  ipcMain.handle(IPC.idleSleepPreview, (_event, input: unknown) => getIdleSleepPreview(ShutdownTargetSchema.parse(input).target));
  ipcMain.handle(IPC.shutdownStatus, (_event, input: unknown) => getShutdownStatus(ShutdownTargetSchema.parse(input).target));
  ipcMain.handle(IPC.shutdownArm, (_event, input: unknown) => {
    const parsed = ShutdownArmSchema.parse(input);
    return armShutdown(parsed.target, parsed);
  });
  ipcMain.handle(IPC.shutdownDisarm, (_event, input: unknown) => disarmShutdown(ShutdownTargetSchema.parse(input).target));
  ipcMain.handle(IPC.projectIcons, (_event, input: unknown) => getProjectIcons(IconInputSchema.parse(input).projects));
  ipcMain.handle(IPC.toolsInfo, () => getToolsInfo());
  ipcMain.handle(IPC.t3Threads, (_event, input: unknown) => getT3Threads(PathsInputSchema.parse(input).paths));
  ipcMain.handle(IPC.toolOpen, (_event, input: unknown) => {
    const parsed = ToolOpenInputSchema.parse(input);
    return openInTool(parsed.tool, parsed.path);
  });
  ipcMain.handle(IPC.reveal, async (_event, path: unknown) => {
    if (typeof path !== "string" || !path.startsWith("/")) return false;
    const exists = await stat(path).then(() => true, () => false);
    if (exists) shell.showItemInFolder(path);
    return exists;
  });
  ipcMain.handle(IPC.sizes, (_event, input: unknown) => sizeService.get(SizeInputSchema.parse(input)));
  ipcMain.handle(IPC.prunePreview, (_event, input: unknown) => prune(PruneInputSchema.parse(input), true));
  ipcMain.handle(IPC.pruneRun, (_event, input: unknown) => prune(PruneInputSchema.parse(input), false));
  ipcMain.handle(IPC.deleteWorktree, async (_event, input: unknown): Promise<DeleteResult> => {
    const request = DeleteRequestSchema.parse(input);
    if (moving) return { ok: false, needsForce: false, error: "A move is running. Try again when it finishes.", notes: [] };
    if (request.location === "vm" && request.target === null) return { ok: false, needsForce: false, error: "No VM is configured.", notes: [] };
    const result = await deleteWorktree(request);
    if (result.ok) sizeService.forget(`${request.location}:${request.path}`);
    return result;
  });
  ipcMain.handle(IPC.iconChoose, async (_event, input: unknown) => {
    const { repo } = IconRepoSchema.parse(input);
    const options = { title: "Choose a project icon", properties: ["openFile" as const], filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "svg"] }] };
    const parent = BrowserWindow.getFocusedWindow();
    const picked = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    const file = picked.filePaths[0];
    if (picked.canceled || file === undefined) return { ok: false, cancelled: true, error: null };
    return saveCustomIcon(repo, file);
  });
  ipcMain.handle(IPC.iconClear, async (_event, input: unknown) => clearCustomIcon(IconRepoSchema.parse(input).repo));
  ipcMain.handle(IPC.openMacTerminal, (_event, path: unknown) => openMacTerminal(path));
  ipcMain.handle(IPC.openTerminal, (_event, input: unknown) => openVmTerminal(TerminalInputSchema.parse(input)));
  ipcMain.handle(IPC.twinSync, (_event, input: unknown) => compareTwins(TwinSyncInputSchema.parse(input)));
  ipcMain.handle(IPC.moveStart, async (_event, input: unknown): Promise<MoveResult> => {
    const request = MoveRequestSchema.parse(input);
    if (moving) return { ok: false, error: "Another move is already running.", note: null, vmPath: null };
    moving = true;
    try {
      const result = await runMove(request, sshRemote(request.target), (progress) => broadcast(IPC.moveProgress, progress));
      await writeMoveRecord(request, result, defaultRecordDir());
      if (result.ok && request.direction === "to-vm" && request.hostRepo) {
        clipboard.writeText(request.branch);
        return { ...result, note: `${result.note ?? ""} The branch name is on your clipboard.`.trim() };
      }
      return result;
    } finally {
      moving = false;
    }
  });
  return beforeRgbQuit;
}
