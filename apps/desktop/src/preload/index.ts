import { contextBridge, ipcRenderer } from "electron";
import { IPC, type Api } from "@vmc/shared/bridge";

const api: Api = {
  platform: process.platform,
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
  setAppPrefs: (input) => ipcRenderer.invoke(IPC.appPrefs, input),
  setForwardConfig: (input) => ipcRenderer.invoke(IPC.forwardConfig, input),
  scanProjectDependencies: (input) => ipcRenderer.invoke(IPC.scanProjectDependencies, input),
  npmMaintenanceEnabled: () => ipcRenderer.invoke(IPC.npmMaintenanceEnabled),
  confirmNpmMaintenance: (input) => ipcRenderer.invoke(IPC.confirmNpmMaintenance, input),
  getCleanupPreview: (input) => ipcRenderer.invoke(IPC.cleanupPreview, input),
  getWeeklyCleanupReview: (input) => ipcRenderer.invoke(IPC.weeklyCleanupReview, input),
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
  getRgbRemoteStatus: (profileKey) => ipcRenderer.invoke(IPC.rgbRemoteStatus, profileKey),
  controlRgbRemote: (profileKey, input) => ipcRenderer.invoke(IPC.rgbRemoteControl, profileKey, input),
  getRgbStatus: () => ipcRenderer.invoke(IPC.rgbStatus),
  chooseRgbFile: (input) => ipcRenderer.invoke(IPC.rgbChoose, input),
  applyRgb: (input) => ipcRenderer.invoke(IPC.rgbApply, input),
  clearRgb: () => ipcRenderer.invoke(IPC.rgbClear),
  getPcModeSelection: () => ipcRenderer.invoke(IPC.getPcModeSelection),
  checkWorkModeReadiness: () => ipcRenderer.invoke(IPC.checkWorkModeReadiness),
  setPcModeSelection: (mode) => ipcRenderer.invoke(IPC.setPcModeSelection, mode),
  getPcPresence: () => ipcRenderer.invoke(IPC.pcPresenceStatus),
  enablePcPresence: () => ipcRenderer.invoke(IPC.pcPresenceEnable),
  disablePcPresence: () => ipcRenderer.invoke(IPC.pcPresenceDisable),
  setManualPcPresence: (state) => ipcRenderer.invoke(IPC.pcPresenceManual, state),
  copyPcPresenceKey: () => ipcRenderer.invoke(IPC.pcPresenceCopyKey),
  getIdleSleepPreview: (input) => ipcRenderer.invoke(IPC.idleSleepPreview, input),
  getShutdownStatus: (input) => ipcRenderer.invoke(IPC.shutdownStatus, input),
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
  onNavigate: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, section: string) => listener(section);
    ipcRenderer.on(IPC.navigate, handler);
    return () => {
      ipcRenderer.removeListener(IPC.navigate, handler);
    };
  },
};

contextBridge.exposeInMainWorld("api", api);
