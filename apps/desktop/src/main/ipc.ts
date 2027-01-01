import { findTowns, TownSchema, WEATHER_SOURCE } from "@vmc/shared/weather";
import { newVersion } from "./services/newVersion";
import { weatherOver } from "./services/weather";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell } from "electron";
import { TAILSCALE_APP } from "./config";
import { HelperControlSchema, HelperSaveInputSchema, type HelperSaved, AlexaWakeInputSchema, DeleteRequestSchema, AppPrefsSchema, ForwardConfigSchema, IPC, ShutdownArmSchema, HostAppInputSchema, LanMouseInputSchema, GamingInputSchema, PowerInputSchema, ShutdownTargetSchema, TwinSyncInputSchema, VmStorageInputSchema, PathsInputSchema, ToolOpenInputSchema, IconInputSchema, IconRepoSchema, PruneInputSchema, SizeInputSchema, MacInputSchema, MoveRequestSchema, TerminalInputSchema, VmInputSchema, VmTargetSchema, WakeInputSchema, RemoteT3InputSchema, type AlexaWakeSaved, type DeleteResult, type MoveResult } from "@vmc/shared";
import { runMove, writeMoveRecord, defaultRecordDir } from "./services/move/flow";
import { sshRemote } from "./services/move/remote";
import { isAllowedLoginUrl } from "./services/urls";
import { getTailscaleStatus } from "./services/tailscale";
import { connectTailscale, disconnectTailscale } from "./services/tailscaleControl";
import { openMacTerminal, openVmTerminal } from "./services/terminal";
import { getVmSnapshot } from "./services/vm";
import { compareTwins } from "./services/move/twin";
import { wakeableHost, getForwardRevision, getForwardConfig, getHostSleep, noteSleepRequest, refreshLink, setForwardConfig } from "./services/forwardLoop";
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
import { isPopoverFrame, isTrustedAppFrame, isTrustedAppMainFrame } from "./trustedAppFrame";
import { createPcModeSelectionStore } from "./services/pcModeSelection";
import { registerAutoSleep } from "./services/autoSleepNative";
import { armShutdown, disarmShutdown, getShutdownStatus } from "./services/shutdown";
import { deleteWorktree, prune } from "./services/cleanup";
import { clearCustomIcon, getProjectIcons, saveCustomIcon } from "./services/projectIcon";
import { getT3Threads, getToolsInfo, openInTool } from "./services/tools";
import { sizeService } from "./services/sizes";
import { listMacWorktrees } from "./services/worktrees";
import { triggerWake } from "@vmc/shared/voice-monkey";
import { checkHelper, helperLink, parseHelperLink, type HelperPair } from "@vmc/shared/helper";
import { wakeHost } from "./services/wake";
import { controlHelper, helperStatus } from "./services/homeHelper";
import { findMac } from "./services/pcMac";
import { createProfileStore } from "./services/privateFile";
import { createVoiceMonkeyStore } from "./services/voiceMonkeyStore";
import { checkWakeConnection } from "./services/wakeConnection";
import { DevPreviewRequestSchema, PhoneControlSchema, NpmMaintenanceInputSchema, RoutineInputSchema, SpaceCleanInputSchema, SpaceTargetSchema, type SpaceReady } from "@vmc/shared";
import { listDevPreviews, openDevPreview } from "./services/devPreview";
import { controlPhone } from "./services/phone";
import { resizePopover } from "./windows";
import { cleanSpace, scanSpace, spaceKey } from "./services/space";
import { reviewSpace } from "./services/spaceReview";
import { cleanupRoutines } from "./services/diskWatch";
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
  const voiceMonkey = createVoiceMonkeyStore(join(app.getPath("userData"), "voice-monkey.json"));
  const helpers = createProfileStore<HelperPair>(join(app.getPath("userData"), "wake-helpers.json"), (saved) => {
    const helper = saved as HelperPair | null;
    return helper ? parseHelperLink(helperLink(helper)) : null;
  });
  ipcMain.handle(IPC.tailscaleStatus, (_event, name: unknown) => getTailscaleStatus(typeof name === "string" && /^[A-Za-z0-9-]{1,63}$/.test(name) ? name : undefined));
  ipcMain.handle(IPC.tailscaleConnect, () => connectTailscale());
  ipcMain.handle(IPC.tailscaleDisconnect, () => disconnectTailscale());
  ipcMain.handle(IPC.openApproval, async (_event, url: unknown) => {
    const status = getLinkStatus();
    if (!isTrustedAppFrame(_event) || status.state !== "approval" || status.approvalUrl !== url ||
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
  ipcMain.handle(IPC.scanDevPreviews, (event) => isTrustedAppFrame(event)
    ? listDevPreviews() : { status: "unavailable", message: "Open Dev Preview from the main window." });
  ipcMain.handle(IPC.openDevPreview, (event, input: unknown) => {
    const parsed = DevPreviewRequestSchema.safeParse(input);
    return isTrustedAppFrame(event) && parsed.success
      ? openDevPreview(parsed.data) : { status: "unavailable", message: "This preview is not available." };
  });
  ipcMain.handle(IPC.remoteT3Open, (_event, input: unknown) => openInRemoteT3(RemoteT3InputSchema.parse(input)));
  ipcMain.handle(IPC.wakeHost, (event, input: unknown) => {
    const { profileId } = WakeInputSchema.parse(input);
    const pc = isTrustedAppFrame(event) ? wakeableHost(profileId) : null;
    if (!pc) return { ok: false, alexa: false, helper: false, error: "This PC isn't the selected one, or it's already on." };
    return wakeHost({ mac: pc.mac, key: voiceMonkey.get(profileId), helper: helpers.get(profileId) });
  });
  ipcMain.handle(IPC.alexaWake, (event, profileId: unknown) =>
    isTrustedAppFrame(event) && typeof profileId === "string" ? voiceMonkey.get(profileId)?.device ?? null : null);
  ipcMain.handle(IPC.alexaWakeSave, async (event, input: unknown): Promise<AlexaWakeSaved> => {
    const parsed = AlexaWakeInputSchema.safeParse(input);
    if (!isTrustedAppMainFrame(event) || !parsed.success) return { ok: false, error: "Fill in the trigger ID and the token." };
    const { profileId, device } = parsed.data;
    const token = parsed.data.token || voiceMonkey.get(profileId)?.token;
    if (!token) return { ok: false, error: "Paste the token too." };
    try {
      await triggerWake({ device, token });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Voice Monkey couldn't run the routine." };
    }
    try {
      voiceMonkey.set(profileId, { device, token });
    } catch {
      return { ok: false, error: "Alexa got it, but the key couldn't be saved on this computer." };
    }
    return { ok: true, error: null };
  });
  ipcMain.handle(IPC.openVoiceMonkey, async (event) => {
    if (isTrustedAppMainFrame(event)) await shell.openExternal("https://app.voicemonkey.io/routines");
  });
  ipcMain.handle(IPC.alexaWakeRemove, (event, profileId: unknown) => {
    if (isTrustedAppMainFrame(event) && typeof profileId === "string") voiceMonkey.remove(profileId);
  });
  ipcMain.handle(IPC.helperWake, (event, profileId: unknown) => {
    const helper = isTrustedAppFrame(event) && typeof profileId === "string" ? helpers.get(profileId) : null;
    return helper && { host: helper.host };
  });
  ipcMain.handle(IPC.helperWakeSave, async (event, input: unknown): Promise<HelperSaved> => {
    const parsed = HelperSaveInputSchema.safeParse(input);
    const helper = parsed.success ? parseHelperLink(parsed.data.link) : null;
    if (!isTrustedAppMainFrame(event) || !parsed.success || !helper) return { ok: false, error: "That isn't a home helper link. Copy it again on the helper." };
    try {
      const name = await checkHelper(helper);
      helpers.set(parsed.data.profileId, helper);
      return { ok: true, name };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Couldn't save the home helper on this computer." };
    }
  });
  ipcMain.handle(IPC.helperWakeRemove, (event, profileId: unknown) => {
    if (isTrustedAppMainFrame(event) && typeof profileId === "string") helpers.remove(profileId);
  });
  ipcMain.handle(IPC.helperStatus, () => helperStatus());
  ipcMain.handle(IPC.helperControl, (event, input: unknown) => {
    const parsed = HelperControlSchema.safeParse(input);
    if (!isTrustedAppMainFrame(event)) return helperStatus();
    return parsed.success ? controlHelper(parsed.data) : { ...helperStatus(), problem: "Write the PC's MAC address like aa:bb:cc:dd:ee:ff." };
  });
  ipcMain.handle(IPC.findMac, (event, input: unknown) => {
    const parsed = VmTargetSchema.safeParse(input);
    return isTrustedAppMainFrame(event) && parsed.success ? findMac(parsed.data) : { ok: false, error: "Connect to the PC first." };
  });
  ipcMain.handle(IPC.checkWakeConnection, (event, input: unknown) => {
    const parsed = VmTargetSchema.safeParse(input);
    if (!isTrustedAppFrame(event) || !parsed.success) {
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
  ipcMain.handle(IPC.popoverHeight, (event, height: unknown) => {
    const popover = BrowserWindow.fromWebContents(event.sender);
    if (popover && isPopoverFrame(event) && typeof height === "number" && Number.isFinite(height)) resizePopover(popover, height);
  });
  ipcMain.handle(IPC.macWorktrees, (_event, input: unknown) => listMacWorktrees(MacInputSchema.parse(input).repos));
  ipcMain.handle(IPC.vmSnapshot, (_event, input: unknown) => {
    const parsed = VmInputSchema.parse(input);
    return getVmSnapshot(parsed.target, parsed.repos);
  });
  ipcMain.handle(IPC.linkStatus, () => getLinkStatus());
  ipcMain.handle(IPC.linkRefresh, () => refreshLink());
  ipcMain.handle(IPC.appVersion, () => app.getVersion());
  ipcMain.handle(IPC.newVersion, () => newVersion());
  ipcMain.handle(IPC.newVersionOpen, async (event, what: unknown) => {
    const found = newVersion();
    if (found && isTrustedAppMainFrame(event)) await shell.openExternal(what === "download" && found.download ? found.download : found.url);
  });
  ipcMain.handle(IPC.weather, (_event, town: unknown) => weatherOver(TownSchema.parse(town)));
  ipcMain.handle(IPC.weatherTowns, (_event, text: unknown) => findTowns(String(text)));
  ipcMain.handle(IPC.weatherSource, async (event) => {
    if (isTrustedAppMainFrame(event)) await shell.openExternal(WEATHER_SOURCE.url);
  });
  ipcMain.handle(IPC.appPrefs, (_event, input: unknown) => setPrefs(AppPrefsSchema.parse(input)));
  ipcMain.handle(IPC.forwardConfig, (_event, input: unknown) => setForwardConfig(ForwardConfigSchema.parse(input)));
  ipcMain.handle(IPC.weeklyCleanupReview, (_event, input: unknown) => weeklyCleanup.read(VmStorageInputSchema.parse(input).target));
  const lastScan = new Map<string, SpaceReady>();
  const mainWindowOnly = { status: "unavailable", reason: "Cleanup is only available from the Elsewhere window." } as const;
  ipcMain.handle(IPC.spaceScan, async (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return mainWindowOnly;
    const target = SpaceTargetSchema.parse(input);
    const scan = await scanSpace(target);
    if (scan.status === "ready") lastScan.set(spaceKey(target), scan);
    return scan;
  });
  ipcMain.handle(IPC.spaceReview, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return mainWindowOnly;
    const target = SpaceTargetSchema.parse(input);
    const scan = lastScan.get(spaceKey(target));
    return scan ? reviewSpace(target, scan) : { status: "unavailable", reason: "Scan this computer first." };
  });
  ipcMain.handle(IPC.spaceClean, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) return mainWindowOnly;
    return cleanSpace(SpaceCleanInputSchema.parse(input));
  });
  ipcMain.handle(IPC.routines, (_event, input: unknown) => cleanupRoutines.read(SpaceTargetSchema.parse(input)));
  ipcMain.handle(IPC.setRoutine, (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event)) throw new Error("Routines can only be changed from the Elsewhere window.");
    return cleanupRoutines.set(RoutineInputSchema.parse(input));
  });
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
  ipcMain.handle(IPC.hostSleep, () => getHostSleep());
  ipcMain.handle(IPC.power, async (_event, input: unknown) => {
    const parsed = PowerInputSchema.parse(input);
    const result = await powerAction(parsed.target, parsed.action, parsed.force === true);
    const selected = getForwardConfig().target;
    if (result.ok && parsed.action === "sleep" && selected?.host === parsed.target.host && selected.user === parsed.target.user) noteSleepRequest();
    return result;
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
  const beforeRgbQuit = registerNativeRgbClient(app.getPath("userData"));
  ipcMain.handle(IPC.rgbStatus, (event) => isTrustedAppMainFrame(event) ? rgb.refresh() : { supported: false });
  ipcMain.handle(IPC.rgbChoose, async (event, role: unknown, name: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    const result = await rgb.choose(role, name);
    if (result.status === "updated") rgbRelay.stop();
    return result;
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
  registerAutoSleep(pcMode, app.getPath("userData"));
  ipcMain.handle(IPC.setPcModeSelection, (event, mode: unknown) => {
    if (!isTrustedAppMainFrame(event)) return { status: "unsupported" };
    rgbRelay.modeChanged();
    return pcMode.set(mode).finally(rgbRelay.modeChanged);
  });
  ipcMain.handle(IPC.phoneControl, (event, input: unknown) => {
    // The pairing code gives control of the PC's power, so only the main window can ask for it.
    if (!isTrustedAppMainFrame(event)) return { state: "unavailable", message: "Open Elsewhere to manage phones." };
    return controlPhone(PhoneControlSchema.parse(input));
  });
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
