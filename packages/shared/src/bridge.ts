import type { Town, Weather } from "./weather";
import type { NpmMaintenanceInput, NpmMaintenanceResult } from "./npmMaintenance";
import type { RoutineInput, Routines, SpaceCleanInput, SpaceCleanResult, SpaceReview, SpaceScan, SpaceTarget } from "./space";
import type { DevPreviewList, DevPreviewOpen, DevPreviewRequest } from "./devPreview";
import type { RgbAction, RgbAwayRequest, RgbAwayStatus, RgbResult, RgbStatus, RgbRelayRequest, RgbRelayStatus, RgbRemoteClientRequest, RgbRemoteClientStatus } from "./rgb";
import type { LocalAppCacheClear, LocalAppCacheSize, WeeklyCleanupReview } from "./cleanup";
import type { PcModeSelection, PcOperatingMode } from "./pcModeSelection";
import type { PhoneControl, PhoneServer } from "./phoneServer";
import type { FoundMac, HelperControl, HelperSaved, HelperSaveInput, HelperStatus } from "./helper";
import type { AutoSleepSettings, AutoSleepStatus, PublishedSleep } from "./hostSleep";
import type { TailscaleStatus } from "./status";
import type { TailscaleControlResult } from "./status";
import type { MoveProgress, MoveRequest, MoveResult, TwinSyncInput, TwinSyncResult } from "./move";
import type { HostAppInput, HostAppResult } from "./hostApp";
import type { LanMouseInput, LanMouseStatus } from "./lanMouse";
import type { GamingInput, GamingResult, PowerInput } from "./pcMode";
import type { ShutdownArm, ShutdownStatus, ShutdownTarget } from "./shutdown";
import type { AlexaWakeInput, AlexaWakeSaved, AppPrefs, ForwardConfig, LinkStatus, VmStorage, VmStorageInput, WakeCheckResult, WakeInput, WakeResult } from "./ports";
import type { T3Threads, ToolOpenInput, ToolOpenResult, RemoteT3Input, RemoteT3Result, ToolsInfo, DeleteRequest, DeleteResult, IconChoiceResult, IconInput, ProjectIcons, PruneInput, PruneResult, SizeInput, SizeResult, VmInput, VmSnapshot, Worktree, TerminalInput, VmTarget } from "./worktree";

export const IPC = {
  tailscaleStatus: "tailscale:status",
  openMainWindow: "window:open-main",
  navigate: "window:navigate",
  popoverHeight: "window:popover-height",
  macWorktrees: "worktrees:mac",
  vmSnapshot: "vm:snapshot",
  moveStart: "move:start",
  twinSync: "move:twin-sync",
  moveProgress: "move:progress",
  openTerminal: "vm:open-terminal",
  openMacTerminal: "terminal:open-mac",
  openTailscale: "app:open-tailscale",
  scanDevPreviews: "dev-preview:scan",
  openDevPreview: "dev-preview:open",
  wakeHost: "host:wake",
  checkWakeConnection: "host:wake:check",
  alexaWake: "host:wake:alexa",
  openVoiceMonkey: "host:wake:voice-monkey",
  alexaWakeSave: "host:wake:alexa-save",
  alexaWakeRemove: "host:wake:alexa-remove",
  helperWake: "host:wake:helper",
  helperWakeSave: "host:wake:helper-save",
  helperWakeRemove: "host:wake:helper-remove",
  helperStatus: "helper:status",
  helperControl: "helper:control",
  findMac: "host:mac",
  remoteT3Open: "tools:remote-t3-open",
  openApproval: "app:open-approval",
  projectIcons: "icons:get",
  sizes: "worktrees:sizes",
  toolsInfo: "tools:info",
  t3Threads: "tools:t3-threads",
  toolOpen: "tools:open",
  reveal: "tools:reveal",
  prunePreview: "worktrees:prune-preview",
  pruneRun: "worktrees:prune-run",
  deleteWorktree: "worktrees:delete",
  iconChoose: "icons:choose",
  iconClear: "icons:clear",
  tailscaleConnect: "tailscale:connect",
  tailscaleDisconnect: "tailscale:disconnect",
  forwardConfig: "vm:forward-config",
  appPrefs: "app:prefs",
  appVersion: "app:version",
  newVersion: "app:new-version",
  newVersionOpen: "app:new-version-open",
  weather: "weather:read",
  weatherTowns: "weather:towns",
  weatherSource: "weather:source",
  linkStatus: "vm:link-status",
  linkRefresh: "vm:link-refresh",
  linkChanged: "vm:link-changed",
  weeklyCleanupReview: "vm:weekly-cleanup-review",
  spaceScan: "space:scan",
  spaceReview: "space:review",
  spaceClean: "space:clean",
  routines: "space:routines",
  setRoutine: "space:set-routine",
  npmMaintenanceEnabled: "vm:npm-maintenance:enabled",
  confirmNpmMaintenance: "vm:npm-maintenance:confirm",
  localAppCacheSize: "local:app-http-cache:size",
  clearLocalAppCache: "local:app-http-cache:confirm-clear",
  vmStorage: "vm:storage",
  macStorage: "storage:mac",
  rgbRelayStatus: "local:rgb:relay-status",
  rgbRelayControl: "local:rgb:relay-control",
  rgbAwayStatus: "local:rgb:away-status",
  rgbAwayControl: "local:rgb:away-control",
  rgbRemoteStatus: "remote:rgb:status",
  rgbRemoteControl: "remote:rgb:control",
  rgbStatus: "local:rgb:status",
  rgbChoose: "local:rgb:choose",
  rgbApply: "local:rgb:apply",
  rgbClear: "local:rgb:clear",
  getPcModeSelection: "local:pc-mode:read",
  autoSleepStatus: "local:auto-sleep:status",
  autoSleepSet: "local:auto-sleep:set",
  hostSleep: "host-sleep:status",
  setPcModeSelection: "local:pc-mode:set",
  shutdownStatus: "shutdown:status",
  hostApp: "host:app",
  notifyTest: "app:notify-test",
  lanMouse: "lanmouse:control",
  gamingMode: "pcmode:gaming",
  power: "pcmode:power",
  phoneControl: "phone:control",
  shutdownArm: "shutdown:arm",
  shutdownDisarm: "shutdown:disarm",
} as const;

export type NotificationTestResult = "shown" | "failed" | "unsupported" | "unconfirmed";

export interface NewVersion {
  version: string;
  /** Its page on GitHub. */
  url: string;
  /** The installer for this computer, once the release has it. */
  download: string | null;
}

export interface Api {
  platform: string;
  /** Whether a window can let the desktop behind it through. */
  seeThrough: boolean;
  getTailscaleStatus(vmName?: string): Promise<TailscaleStatus>;
  getMacWorktrees(repos: string[]): Promise<Worktree[]>;
  getVmSnapshot(input: VmInput): Promise<VmSnapshot>;
  startMove(request: MoveRequest): Promise<MoveResult>;
  compareTwins(input: TwinSyncInput): Promise<TwinSyncResult>;
  onMoveProgress(listener: (progress: MoveProgress) => void): () => void;
  openVmTerminal(input: TerminalInput): Promise<string | null>;
  openMacTerminal(path: string): Promise<string | null>;
  openTailscale(): Promise<string | null>;
  scanDevPreviews(): Promise<DevPreviewList>;
  openDevPreview(input: DevPreviewRequest): Promise<DevPreviewOpen>;
  wakeHost(input: WakeInput): Promise<WakeResult>;
  checkWakeConnection(target: VmTarget): Promise<WakeCheckResult>;
  /** The saved Voice Monkey trigger ID. The token never comes back to the page. */
  getAlexaWake(profileId: string): Promise<string | null>;
  /** Runs the routine once and saves the key only if Alexa took it. */
  saveAlexaWake(input: AlexaWakeInput): Promise<AlexaWakeSaved>;
  removeAlexaWake(profileId: string): Promise<void>;
  openVoiceMonkey(): Promise<void>;
  /** The home helper this computer asks to wake the PC. Its secret never comes back to the page. */
  getHelperWake(profileId: string): Promise<{ host: string } | null>;
  /** Asks the helper first and saves it only if it answers. */
  saveHelperWake(input: HelperSaveInput): Promise<HelperSaved>;
  removeHelperWake(profileId: string): Promise<void>;
  /** This computer as the home helper. */
  getHelperStatus(): Promise<HelperStatus>;
  controlHelper(input: HelperControl): Promise<HelperStatus>;
  /** Asks the PC for the address of its network card. */
  findMac(target: VmTarget): Promise<FoundMac>;
  openInRemoteT3(input: RemoteT3Input): Promise<RemoteT3Result>;
  openApproval(url: string): Promise<boolean>;
  getProjectIcons(input: IconInput): Promise<ProjectIcons>;
  getTools(): Promise<ToolsInfo>;
  getT3Threads(paths: string[]): Promise<T3Threads>;
  openInTool(input: ToolOpenInput): Promise<ToolOpenResult>;
  revealInFinder(path: string): Promise<boolean>;
  getWorktreeSizes(input: SizeInput): Promise<SizeResult>;
  previewPrune(input: PruneInput): Promise<PruneResult>;
  runPrune(input: PruneInput): Promise<PruneResult>;
  deleteWorktree(request: DeleteRequest): Promise<DeleteResult>;
  chooseProjectIcon(repo: string): Promise<IconChoiceResult>;
  clearProjectIcon(repo: string): Promise<void>;
  connectTailscale(): Promise<TailscaleControlResult>;
  disconnectTailscale(): Promise<TailscaleControlResult>;
  setForwardConfig(input: ForwardConfig): Promise<void>;
  setAppPrefs(input: AppPrefs): Promise<void>;
  getLinkStatus(): Promise<LinkStatus>;
  refreshLinkStatus(): Promise<LinkStatus>;
  onLinkStatus(listener: (status: LinkStatus) => void): () => void;
  getWeeklyCleanupReview(input: VmStorageInput): Promise<WeeklyCleanupReview | null>;
  /** Read-only. null is the computer this app runs on. */
  scanSpace(target: SpaceTarget): Promise<SpaceScan>;
  /** Asks Claude Code on that computer about the last scan. */
  reviewSpace(target: SpaceTarget): Promise<SpaceReview>;
  cleanSpace(input: SpaceCleanInput): Promise<SpaceCleanResult>;
  getRoutines(target: SpaceTarget): Promise<Routines>;
  setRoutine(input: RoutineInput): Promise<Routines>;
  npmMaintenanceEnabled(): Promise<boolean>;
  confirmNpmMaintenance(input: NpmMaintenanceInput): Promise<NpmMaintenanceResult>;
  getLocalAppCacheSize(): Promise<LocalAppCacheSize>;
  clearLocalAppCache(): Promise<LocalAppCacheClear>;
  getVmStorage(input: VmStorageInput): Promise<VmStorage>;
  getMacStorage(): Promise<VmStorage>;
  powerAction(input: PowerInput): Promise<GamingResult>;
  startGamingMode(input: GamingInput): Promise<GamingResult>;
  controlLanMouse(input: LanMouseInput): Promise<LanMouseStatus>;
  sendTestNotification(): Promise<NotificationTestResult>;
  controlHostApp(input: HostAppInput): Promise<HostAppResult>;
  getRgbRelayStatus(): Promise<RgbRelayStatus>;
  controlRgbRelay(input: RgbRelayRequest): Promise<RgbRelayStatus>;
  getRgbAwayStatus(): Promise<RgbAwayStatus>;
  controlRgbAway(input: RgbAwayRequest): Promise<RgbAwayStatus>;
  getRgbRemoteStatus(profileKey: string): Promise<RgbRemoteClientStatus>;
  controlRgbRemote(profileKey: string, input: RgbRemoteClientRequest): Promise<RgbRemoteClientStatus>;
  getRgbStatus(): Promise<RgbStatus>;
  chooseRgbProfile(role: RgbAction, name: string): Promise<RgbResult>;
  applyRgb(input: RgbAction): Promise<RgbResult>;
  clearRgb(): Promise<RgbResult>;
  getPcModeSelection(): Promise<PcModeSelection>;
  /** Automatic sleep of this Windows PC. */
  getAutoSleep(): Promise<AutoSleepStatus>;
  setAutoSleep(settings: AutoSleepSettings): Promise<AutoSleepStatus>;
  /** What the selected PC last said about its automatic sleep, or null without a recent report. */
  getHostSleep(): Promise<PublishedSleep | null>;
  setPcModeSelection(mode: PcOperatingMode): Promise<PcModeSelection>;
  /** The server in WSL that the Android app talks to. */
  controlPhone(input: PhoneControl): Promise<PhoneServer>;
  getShutdownStatus(input: ShutdownTarget): Promise<ShutdownStatus>;
  armShutdown(input: ShutdownArm): Promise<ShutdownStatus>;
  disarmShutdown(input: ShutdownTarget): Promise<ShutdownStatus>;
  openMainWindow(section?: string): Promise<void>;
  /** The version of the running app. */
  getAppVersion(): Promise<string>;
  /** A release newer than this app, once a check found one. */
  getNewVersion(): Promise<NewVersion | null>;
  /** Starts the download in the browser, or opens the page on GitHub. */
  openNewVersion(what: "download" | "page"): Promise<void>;
  /** The sky over a town, for the Weather theme. Null when it couldn't be read. */
  getWeather(town: Town): Promise<Weather | null>;
  findTowns(text: string): Promise<Town[]>;
  /** The page of the service the weather comes from. */
  openWeatherSource(): Promise<void>;
  /** Fits the menu bar window to its content. */
  setPopoverHeight(height: number): Promise<void>;
  onNavigate(listener: (section: string) => void): () => void;
}
