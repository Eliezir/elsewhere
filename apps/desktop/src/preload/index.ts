import { contextBridge, ipcRenderer } from "electron";
import { IPC, type Api } from "@vmc/shared/bridge";

const api: Api = {
  platform: process.platform,
  // Windows can do it from 11 22H2, which is build 22621.
  seeThrough: process.platform === "darwin" || (process.platform === "win32" && Number(process.getSystemVersion().split(".")[2]) >= 22621),
  getTailscaleStatus: (vmName) => ipcRenderer.invoke(IPC.tailscaleStatus, vmName),
  getMacWorktrees: (repos) => ipcRenderer.invoke(IPC.macWorktrees, { repos }),
  getLinkStatus: () => ipcRenderer.invoke(IPC.linkStatus),
  refreshLinkStatus: () => ipcRenderer.invoke(IPC.linkRefresh),
  onLinkStatus: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: Parameters<typeof listener>[0]) => listener(status);
    ipcRenderer.on(IPC.linkChanged, handler);
    return () => {
      ipcRenderer.removeListener(IPC.linkChanged, handler);
    };
  },
  getAppVersion: () => ipcRenderer.invoke(IPC.appVersion),
  getNewVersion: () => ipcRenderer.invoke(IPC.newVersion),
  openNewVersion: (what) => ipcRenderer.invoke(IPC.newVersionOpen, what),
  getWeather: (town) => ipcRenderer.invoke(IPC.weather, town),
  findTowns: (text) => ipcRenderer.invoke(IPC.weatherTowns, text),
  openWeatherSource: () => ipcRenderer.invoke(IPC.weatherSource),
  setAppPrefs: (input) => ipcRenderer.invoke(IPC.appPrefs, input),
  setForwardConfig: (input) => ipcRenderer.invoke(IPC.forwardConfig, input),
  npmMaintenanceEnabled: () => ipcRenderer.invoke(IPC.npmMaintenanceEnabled),
  confirmNpmMaintenance: (input) => ipcRenderer.invoke(IPC.confirmNpmMaintenance, input),
  getWeeklyCleanupReview: (input) => ipcRenderer.invoke(IPC.weeklyCleanupReview, input),
  scanSpace: (target) => ipcRenderer.invoke(IPC.spaceScan, target),
  reviewSpace: (target) => ipcRenderer.invoke(IPC.spaceReview, target),
  cleanSpace: (input) => ipcRenderer.invoke(IPC.spaceClean, input),
  getRoutines: (target) => ipcRenderer.invoke(IPC.routines, target),
  setRoutine: (input) => ipcRenderer.invoke(IPC.setRoutine, input),
  getLocalAppCacheSize: () => ipcRenderer.invoke(IPC.localAppCacheSize),
  clearLocalAppCache: () => ipcRenderer.invoke(IPC.clearLocalAppCache),
  getVmStorage: (input) => ipcRenderer.invoke(IPC.vmStorage, input),
  getMacStorage: () => ipcRenderer.invoke(IPC.macStorage),
  powerAction: (input) => ipcRenderer.invoke(IPC.power, input),
  startGamingMode: (input) => ipcRenderer.invoke(IPC.gamingMode, input),
  controlLanMouse: (input) => ipcRenderer.invoke(IPC.lanMouse, input),
  sendTestNotification: () => ipcRenderer.invoke(IPC.notifyTest),
  controlHostApp: (input) => ipcRenderer.invoke(IPC.hostApp, input),
  getRgbRelayStatus: () => ipcRenderer.invoke(IPC.rgbRelayStatus),
  controlRgbRelay: (input) => ipcRenderer.invoke(IPC.rgbRelayControl, input),
  getRgbAwayStatus: () => ipcRenderer.invoke(IPC.rgbAwayStatus),
  controlRgbAway: (input) => ipcRenderer.invoke(IPC.rgbAwayControl, input),
  getRgbRemoteStatus: (profileKey) => ipcRenderer.invoke(IPC.rgbRemoteStatus, profileKey),
  controlRgbRemote: (profileKey, input) => ipcRenderer.invoke(IPC.rgbRemoteControl, profileKey, input),
  getRgbStatus: () => ipcRenderer.invoke(IPC.rgbStatus),
  chooseRgbProfile: (role, name) => ipcRenderer.invoke(IPC.rgbChoose, role, name),
  applyRgb: (input) => ipcRenderer.invoke(IPC.rgbApply, input),
  clearRgb: () => ipcRenderer.invoke(IPC.rgbClear),
  getPcModeSelection: () => ipcRenderer.invoke(IPC.getPcModeSelection),
  getAutoSleep: () => ipcRenderer.invoke(IPC.autoSleepStatus),
  setAutoSleep: (settings) => ipcRenderer.invoke(IPC.autoSleepSet, settings),
  getHostSleep: () => ipcRenderer.invoke(IPC.hostSleep),
  setPcModeSelection: (mode) => ipcRenderer.invoke(IPC.setPcModeSelection, mode),
  getShutdownStatus: (input) => ipcRenderer.invoke(IPC.shutdownStatus, input),
  controlPhone: (input) => ipcRenderer.invoke(IPC.phoneControl, input),
  armShutdown: (input) => ipcRenderer.invoke(IPC.shutdownArm, input),
  disarmShutdown: (input) => ipcRenderer.invoke(IPC.shutdownDisarm, input),
  getVmSnapshot: (input) => ipcRenderer.invoke(IPC.vmSnapshot, input),
  compareTwins: (input) => ipcRenderer.invoke(IPC.twinSync, input),
  startMove: (request) => ipcRenderer.invoke(IPC.moveStart, request),
  onMoveProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: Parameters<typeof listener>[0]) => listener(progress);
    ipcRenderer.on(IPC.moveProgress, handler);
    return () => {
      ipcRenderer.removeListener(IPC.moveProgress, handler);
    };
  },
  openTailscale: () => ipcRenderer.invoke(IPC.openTailscale),
  scanDevPreviews: () => ipcRenderer.invoke(IPC.scanDevPreviews),
  openDevPreview: (input) => ipcRenderer.invoke(IPC.openDevPreview, input),
  wakeHost: (input) => ipcRenderer.invoke(IPC.wakeHost, input),
  checkWakeConnection: (target) => ipcRenderer.invoke(IPC.checkWakeConnection, target),
  getAlexaWake: (profileId) => ipcRenderer.invoke(IPC.alexaWake, profileId),
  saveAlexaWake: (input) => ipcRenderer.invoke(IPC.alexaWakeSave, input),
  openVoiceMonkey: () => ipcRenderer.invoke(IPC.openVoiceMonkey),
  removeAlexaWake: (profileId) => ipcRenderer.invoke(IPC.alexaWakeRemove, profileId),
  getHelperWake: (profileId) => ipcRenderer.invoke(IPC.helperWake, profileId),
  saveHelperWake: (input) => ipcRenderer.invoke(IPC.helperWakeSave, input),
  removeHelperWake: (profileId) => ipcRenderer.invoke(IPC.helperWakeRemove, profileId),
  getHelperStatus: () => ipcRenderer.invoke(IPC.helperStatus),
  controlHelper: (input) => ipcRenderer.invoke(IPC.helperControl, input),
  findMac: (target) => ipcRenderer.invoke(IPC.findMac, target),
  openInRemoteT3: (input) => ipcRenderer.invoke(IPC.remoteT3Open, input),
  getProjectIcons: (input) => ipcRenderer.invoke(IPC.projectIcons, input),
  getTools: () => ipcRenderer.invoke(IPC.toolsInfo),
  getT3Threads: (paths) => ipcRenderer.invoke(IPC.t3Threads, { paths }),
  openInTool: (input) => ipcRenderer.invoke(IPC.toolOpen, input),
  revealInFinder: (path) => ipcRenderer.invoke(IPC.reveal, path),
  getWorktreeSizes: (input) => ipcRenderer.invoke(IPC.sizes, input),
  previewPrune: (input) => ipcRenderer.invoke(IPC.prunePreview, input),
  runPrune: (input) => ipcRenderer.invoke(IPC.pruneRun, input),
  deleteWorktree: (request) => ipcRenderer.invoke(IPC.deleteWorktree, request),
  chooseProjectIcon: (repo) => ipcRenderer.invoke(IPC.iconChoose, { repo }),
  clearProjectIcon: (repo) => ipcRenderer.invoke(IPC.iconClear, { repo }),
  openApproval: (url) => ipcRenderer.invoke(IPC.openApproval, url),
  connectTailscale: () => ipcRenderer.invoke(IPC.tailscaleConnect),
  disconnectTailscale: () => ipcRenderer.invoke(IPC.tailscaleDisconnect),
  openVmTerminal: (input) => ipcRenderer.invoke(IPC.openTerminal, input),
  openMacTerminal: (path) => ipcRenderer.invoke(IPC.openMacTerminal, path),
  openMainWindow: (section) => ipcRenderer.invoke(IPC.openMainWindow, section),
  setPopoverHeight: (height) => ipcRenderer.invoke(IPC.popoverHeight, height),
  onNavigate: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, section: string) => listener(section);
    ipcRenderer.on(IPC.navigate, handler);
    return () => {
      ipcRenderer.removeListener(IPC.navigate, handler);
    };
  },
};

contextBridge.exposeInMainWorld("api", api);
