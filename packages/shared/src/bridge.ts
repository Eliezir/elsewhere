import type { NpmMaintenanceInput, NpmMaintenanceResult } from "./npmMaintenance";
import type { ProjectDependencyScanInput, ProjectDependencyScanResult } from "./projectDependencies";
import type { DevPreviewList, DevPreviewOpen, DevPreviewRequest } from "./devPreview";
import type { RgbAction, RgbPickTarget, RgbResult, RgbStatus, RgbRelayRequest, RgbRelayStatus, RgbRemoteClientRequest, RgbRemoteClientStatus } from "./rgb";
import type { CleanupPreview, LocalAppCacheClear, LocalAppCacheSize, WeeklyCleanupReview } from "./cleanup";
import type { PcPresence, PcPresenceStatus } from "./pcPresence";
import type { PcModeSelection, PcOperatingMode } from "./pcModeSelection";
import type { WorkModeReadiness } from "./workModeReadiness";
import type { TailscaleStatus } from "./status";
import type { TailscaleControlResult } from "./status";
import type { MoveProgress, MoveRequest, MoveResult, TwinSyncInput, TwinSyncResult } from "./move";
import type { HostAppInput, HostAppResult } from "./hostApp";
import type { LanMouseInput, LanMouseStatus } from "./lanMouse";
import type { GamingInput, GamingResult, PowerInput } from "./pcMode";
import type { IdleSleepPreview, ShutdownArm, ShutdownStatus, ShutdownTarget } from "./shutdown";
import type { AppPrefs, ForwardConfig, LinkStatus, VmStorage, VmStorageInput, WakeCheckResult, WakeInput, WakeResult } from "./ports";
import type { T3Threads, ToolOpenInput, ToolOpenResult, RemoteT3Input, RemoteT3Result, ToolsInfo, DeleteRequest, DeleteResult, IconChoiceResult, IconInput, ProjectIcons, PruneInput, PruneResult, SizeInput, SizeResult, VmInput, VmSnapshot, Worktree, TerminalInput, VmTarget } from "./worktree";

export const IPC = {
  tailscaleStatus: "tailscale:status",
  openMainWindow: "window:open-main",
  navigate: "window:navigate",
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
  linkStatus: "vm:link-status",
  linkRefresh: "vm:link-refresh",
  linkChanged: "vm:link-changed",
  cleanupPreview: "vm:cleanup-preview",
  npmMaintenanceEnabled: "vm:npm-maintenance:enabled",
  confirmNpmMaintenance: "vm:npm-maintenance:confirm",
  scanProjectDependencies: "vm:project-dependencies:scan",
  weeklyCleanupReview: "vm:weekly-cleanup-review",
  localAppCacheSize: "local:app-http-cache:size",
  clearLocalAppCache: "local:app-http-cache:confirm-clear",
  vmStorage: "vm:storage",
  macStorage: "storage:mac",
  rgbRelayStatus: "local:rgb:relay-status",
  rgbRelayControl: "local:rgb:relay-control",
  rgbRemoteStatus: "remote:rgb:status",
  rgbRemoteControl: "remote:rgb:control",
  rgbStatus: "local:rgb:status",
  rgbChoose: "local:rgb:choose",
  rgbApply: "local:rgb:apply",
  rgbClear: "local:rgb:clear",
  getPcModeSelection: "local:pc-mode:read",
  checkWorkModeReadiness: "local:work-mode:readiness",
  setPcModeSelection: "local:pc-mode:set",
  pcPresenceStatus: "local:presence:read",
  pcPresenceEnable: "local:presence:enable",
  pcPresenceDisable: "local:presence:disable",
  pcPresenceManual: "local:presence:manual",
  pcPresenceCopyKey: "local:presence:copy-key",
  idleSleepPreview: "shutdown:preview",
  shutdownStatus: "shutdown:status",
  hostApp: "host:app",
  notifyTest: "app:notify-test",
  lanMouse: "lanmouse:control",
  gamingMode: "pcmode:gaming",
  power: "pcmode:power",
  shutdownArm: "shutdown:arm",
  shutdownDisarm: "shutdown:disarm",
} as const;

export type NotificationTestResult = "shown" | "failed" | "unsupported" | "unconfirmed";

export interface Api {
  platform: string;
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
  getCleanupPreview(input: VmStorageInput): Promise<CleanupPreview>;
  npmMaintenanceEnabled(): Promise<boolean>;
  confirmNpmMaintenance(input: NpmMaintenanceInput): Promise<NpmMaintenanceResult>;
  scanProjectDependencies(input: ProjectDependencyScanInput): Promise<ProjectDependencyScanResult>;
  getWeeklyCleanupReview(input: VmStorageInput): Promise<WeeklyCleanupReview | null>;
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
  getRgbRemoteStatus(profileKey: string): Promise<RgbRemoteClientStatus>;
  controlRgbRemote(profileKey: string, input: RgbRemoteClientRequest): Promise<RgbRemoteClientStatus>;
  getRgbStatus(): Promise<RgbStatus>;
  chooseRgbFile(input: RgbPickTarget): Promise<RgbResult>;
  applyRgb(input: RgbAction): Promise<RgbResult>;
  clearRgb(): Promise<RgbResult>;
  getPcModeSelection(): Promise<PcModeSelection>;
  checkWorkModeReadiness(): Promise<WorkModeReadiness>;
  setPcModeSelection(mode: PcOperatingMode): Promise<PcModeSelection>;
  getPcPresence(): Promise<PcPresenceStatus>;
  enablePcPresence(): Promise<PcPresenceStatus>;
  disablePcPresence(): Promise<PcPresenceStatus>;
  setManualPcPresence(state: PcPresence | null): Promise<PcPresenceStatus>;
  copyPcPresenceKey(): Promise<boolean>;
  getIdleSleepPreview(input: ShutdownTarget): Promise<IdleSleepPreview>;
  getShutdownStatus(input: ShutdownTarget): Promise<ShutdownStatus>;
  armShutdown(input: ShutdownArm): Promise<ShutdownStatus>;
  disarmShutdown(input: ShutdownTarget): Promise<ShutdownStatus>;
  openMainWindow(section?: string): Promise<void>;
  onNavigate(listener: (section: string) => void): () => void;
}
