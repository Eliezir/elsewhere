import { motion, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/lib/motion";
import type { NotificationTestResult, TailscaleControlResult, VmSnapshot } from "@vmc/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Slider } from "@base-ui/react/slider";
import {
  AppWindow,
  BellRing,
  Cable,
  Compass,
  EyeOff,
  FolderGit2,
  Gauge,
  HardDrive,
  LogIn,
  Monitor,
  Network,
  Palette,
  PanelTop,
  RotateCcw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useHostName } from "@/lib/useHost";
import { Button, FIELD, SwitchControl, TextField } from "@/components/controls";
import { ApproveSshButton } from "@/components/ApproveSshButton";
import { ExpandableRow, StatusBadge, type BadgeTone } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { Section, SettingsRow } from "@/components/ui/Section";
import { SkeletonGroup, SkeletonRow } from "@/components/ui/Skeleton";
import { useAction } from "@/lib/useAction";
import { HostSwitcher, OtherMachines } from "@/components/HostSwitcher";
import { FeatureRows } from "@/components/Features";
import { HostAppsRow } from "@/components/HostAppsCard";
import { RgbRelayRow, RgbRemoteRow } from "@/components/RgbRemoteCards";
import { RgbRow } from "@/components/RgbCard";
import { PcModeRow } from "@/components/PcModeSelectionCard";
import { HomeHelperRow } from "@/components/HomeHelperRow";
import { PhoneRow } from "@/components/PhoneRow";
import { ShutdownRow } from "@/components/ShutdownCard";
import { VmTerminalButton } from "@/components/TerminalButtons";
import { useAppVersion, useLinkStatus, useNewVersion, useVmSnapshot } from "@/data/hooks";
import { messageFor, type TailscaleAction } from "@/lib/tailscale";
import { useTailscaleStatus } from "@/lib/queries";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/motion/tabs";
import { connectionLabel, connectionState, selectedLink } from "@/lib/connection";
import { activeOf, hostKind, profilesOf } from "@/lib/hosts";
import { useNavigate } from "@/lib/nav-context";
import { DEFAULT_SETTINGS, useSettings } from "@/lib/settings";

const TABS = ["Connection", "Features", "PC & Peripherals", "Notifications", "Appearance"] as const;
type SettingsTab = (typeof TABS)[number];

/** Let a long row description wrap instead of truncating. */
function wrap(text: string): ReactNode {
  return <span className="whitespace-normal">{text}</span>;
}

function splitCount(value: string): number {
  return value.split("\n").filter((line) => line.trim() !== "").length;
}

function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

// ---------------------------------------------------------------------------------------------
// Connection

type Tone = "ok" | "warn" | "neutral";

function StatusItem({ label, value, tone = "neutral" }: { label: string; value: string; tone?: Tone }) {
  const dot = tone === "ok" ? "bg-[var(--ok)]" : tone === "warn" ? "bg-[var(--warn)]" : "bg-[var(--text-muted)]";
  return (
    <li className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="truncate text-[var(--text-primary)]">{value}</span>
    </li>
  );
}

function RepoField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-[var(--text-secondary)]">{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
        spellCheck={false}
        className={`${FIELD} resize-none font-mono text-xs leading-relaxed`}
      />
      <span className="mt-1 block text-[11px] text-[var(--text-muted)]">{hint}</span>
    </label>
  );
}

function ConnectionTab() {
  const host = useHostName();
  const queryClient = useQueryClient();
  const [settings, update] = useSettings();
  const vm = useVmSnapshot();
  const link = useLinkStatus();
  const { data: tailscale } = useTailscaleStatus();
  const active = activeOf(settings);
  const profiles = profilesOf(settings);
  const state = connectionState(active, link);
  const activeLink = selectedLink(active, link);
  const snapshot = state === "ok" ? vm.data : undefined;
  const health = snapshot?.health ?? null;
  const tsConnected = tailscale?.state === "connected";
  const tsNeedsLogin = tailscale?.backend === "NeedsLogin";
  const tailscaleLabel = tsNeedsLogin ? "sign-in needed" : tsConnected ? "connected" : tailscale === undefined || tailscale.state === "unknown" ? "checking" : "disconnected";

  const [badgeTone, badgeLabel]: [BadgeTone, string] = snapshot?.reachable
    ? ["positive", "Connected"]
    : state === "approval"
      ? ["warning", "Approval needed"]
      : state === "checking"
        ? ["neutral", "Checking"]
        : state === "empty"
          ? ["neutral", "Not set up"]
          : state === "asleep"
            ? ["neutral", "Asleep"]
            : ["error", "No response"];

  const test = useAction(
    async () => {
      await window.api.refreshLinkStatus();
      const result = await vm.refetch();
      if (result.isError) throw result.error;
      return result.data;
    },
    {
      loadingMessage: `Checking SSH to ${host}…`,
      resolve: (result: VmSnapshot | undefined) =>
        !result
          ? { state: "error", message: "No answer yet. Try again." }
          : result.reachable
            ? `Connected to ${host}${result.latencyMs !== null ? ` in ${result.latencyMs} ms` : ""}.`
            : result.approvalUrl
              ? { state: "warning", message: "SSH asks for approval. Approve it under SSH access." }
              : { state: "error", message: result.error ?? `${host} didn't answer.` },
      reject: (error) => (error instanceof Error && error.message ? error.message : `Couldn't reach ${host}.`),
    },
  );

  const tsAction = useAction(
    async (action: TailscaleAction) => {
      const result = await (action === "connect" ? window.api.connectTailscale() : window.api.disconnectTailscale());
      void queryClient.invalidateQueries({ queryKey: ["tailscale-status"] });
      void queryClient.invalidateQueries({ queryKey: ["vm-snapshot"] });
      return { result, action };
    },
    {
      loadingMessage: "Talking to the Tailscale app…",
      resolve: ({ result, action }: { result: TailscaleControlResult; action: TailscaleAction }) =>
        result.ok
          ? action === "connect"
            ? "Connected to your tailnet."
            : "Disconnected from your tailnet."
          : { state: result.signInStarted ? "warning" : "error", message: messageFor(result, action) ?? undefined },
      reject: () => "The request couldn't be sent.",
    },
  );

  const openTailscale = useAction(() => window.api.openTailscale(), {
    resolve: (error: string | null) => (error ? { state: "error", message: error } : undefined),
    reject: () => "Couldn't open the Tailscale app.",
  });

  const sshDescription =
    state === "empty"
      ? "Add a host address and SSH user above."
      : state === "checking"
        ? "Checking SSH…"
        : state === "approval"
          ? "This Mac needs approval before SSH connects."
          : state === "asleep"
            ? `${connectionLabel(state, activeLink)}. SSH reconnects on its own once it wakes.`
          : state === "offline"
            ? (activeLink.message ?? `No response from ${host}.`)
            : `Connected as ${settings.user.trim()}@${settings.host.trim()}.`;

  const peers = tailscale?.peers ?? [];
  const macRepos = splitCount(settings.macRepos);
  const vmRepos = splitCount(settings.vmRepos);
  const tsSwitchLabel = tsNeedsLogin ? "Sign in to your tailnet" : "Connected to your tailnet";

  return (
    <Section title="Connection" titleHidden>
      <div className="flex flex-col gap-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="truncate text-sm font-semibold text-[var(--text-primary)]">{active.name || host}</div>
            <StatusBadge tone={badgeTone}>{badgeLabel}</StatusBadge>
          </div>
          <div className="shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">
            {hostKind(active) === "pc" ? "PC" : "VM"} / Tailscale {tailscaleLabel}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Host address" value={settings.host} onChange={(value) => update({ host: value })} />
          <TextField label="SSH user" value={settings.user} onChange={(value) => update({ user: value })} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Connection status">
              <StatusItem
                label="SSH"
                value={snapshot ? (snapshot.reachable ? `connected · ${snapshot.latencyMs ?? "–"} ms` : (snapshot.error ?? "unreachable")) : connectionLabel(state, activeLink)}
                tone={snapshot?.reachable ? "ok" : "warn"}
              />
              <StatusItem label="Tailscale" value={tailscaleLabel} tone={tsConnected ? "ok" : "warn"} />
              <StatusItem label="Git" value={health?.gitVersion ?? "unknown"} />
              <StatusItem
                label="Claude Code"
                value={health ? (health.claudeInstalled ? "installed" : "not found") : "unknown"}
                tone={health ? (health.claudeInstalled ? "ok" : "warn") : "neutral"}
              />
            </ul>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              {snapshot && vm.dataUpdatedAt ? `Checked at ${clockTime(vm.dataUpdatedAt)} on ${host}` : "Not checked yet"}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <VmTerminalButton disabled={!snapshot?.reachable} />
            <Button
              variant="primary"
              className="!py-1.5"
              state={test.buttonState}
              loadingLabel="Testing…"
              successLabel="Connected"
              disabled={state === "empty"}
              onClick={() => void test.run()}
            >
              Test connection
            </Button>
          </div>
        </div>
        <ResultLine state={test.state} message={test.message} variant="filled" />
      </div>

      <ExpandableRow
        icon={<Monitor />}
        title="Computers"
        description={profiles.length > 1 ? `${profiles.length} saved. ${active.name || "Host"} is the primary host.` : `${active.name || "Host"} is the primary host.`}
        actionLabel="Manage computers"
      >
        <HostSwitcher />
        <OtherMachines />
      </ExpandableRow>

      <SettingsRow
        icon={<ShieldCheck />}
        title="SSH access"
        description={sshDescription}
        control={<StatusBadge tone={state === "ok" ? "positive" : state === "approval" ? "warning" : state === "offline" ? "error" : "neutral"}>{connectionLabel(state, activeLink)}</StatusBadge>}
      >
        {link.state === "approval" && link.approvalUrl ? <ApproveSshButton key={link.approvalUrl} url={link.approvalUrl} /> : null}
      </SettingsRow>

      <ExpandableRow
        icon={<Network />}
        title="Tailscale"
        description={tailscale?.tailnet ? `${tailscale.tailnet}${tailscale.selfIp ? ` · this Mac is ${tailscale.selfIp}` : ""}` : "Uses the Tailscale app running in the background."}
        actionLabel={`View devices${peers.length ? ` · ${peers.length}` : ""}`}
        control={
          <SwitchControl
            label={tsSwitchLabel}
            checked={tsConnected}
            disabled={tsAction.busy || tailscale === undefined}
            onChange={(next) => void tsAction.run(next ? "connect" : "disconnect")}
          />
        }
        footer={tsAction.state !== "idle" ? <ResultLine state={tsAction.state} message={tsAction.message} /> : undefined}
      >
        <div className="flex flex-col gap-2">
          {tailscale === undefined ? (
            <SkeletonGroup label="Loading devices…">
              <SkeletonRow icon={false} lines={1} control="none" className="min-h-10 py-2" />
              <SkeletonRow icon={false} lines={1} control="none" className="min-h-10 py-2" />
            </SkeletonGroup>
          ) : peers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{tsConnected ? "No other devices yet." : "Connect to see the devices on your tailnet."}</p>
          ) : (
            <ul className="flex flex-col gap-1.5" aria-label="Devices on your tailnet">
              {peers.map((peer) => (
                <li key={peer.dnsName || peer.name} className="flex items-center justify-between gap-3 rounded-[10px] bg-[var(--inset)] px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tsConnected && peer.online ? "bg-[var(--ok)]" : "bg-[var(--text-muted)]"}`} />
                    <span className="truncate">{peer.name}</span>
                    {peer.isVm && <StatusBadge tone="positive" className="px-1.5 py-0.5 text-[11px]">Primary</StatusBadge>}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">{`${peer.os ?? ""}${peer.os && peer.ip ? " · " : ""}${peer.ip ?? ""}`}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-1.5 pt-1">
            <Button size="sm" variant="outline" className="self-start" state={openTailscale.buttonState} loadingLabel="Opening…" successLabel="Opened" onClick={() => void openTailscale.run()}>
              Open Tailscale app
            </Button>
            {openTailscale.state === "error" && <ResultLine state="error" message={openTailscale.message} />}
          </div>
        </div>
      </ExpandableRow>

      <ExpandableRow
        icon={<FolderGit2 />}
        title="Repositories"
        description={`${macRepos} on this Mac · ${vmRepos} extra on ${host}`}
        actionLabel="Edit lists"
      >
        <div className="grid gap-3 md:grid-cols-2">
          <RepoField label="On this Mac" hint="One local repository path per line." value={settings.macRepos} onChange={(macRepos) => update({ macRepos })} />
          <RepoField label={`On ${host}`} hint="Extra repositories to list. Projects you move are tracked automatically." value={settings.vmRepos} onChange={(vmRepos) => update({ vmRepos })} />
        </div>
      </ExpandableRow>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// PC & peripherals

function FeaturesTab() {
  const [settings, update] = useSettings();
  const go = useNavigate();
  return (
    <Section title="Features" titleHidden>
      <p className="mb-1 text-[13px] text-[var(--text-secondary)]">What you turn off disappears from the app and stops running. It keeps its settings for when you turn it on again.</p>
      <FeatureRows features={settings.features} onChange={(features) => update({ features })} />
      <SettingsRow icon={<Compass />} title="Tutorial" description="Choose what you use, then see where everything is." control={<Button size="sm" variant="outline" onClick={() => go("tour")}>Start</Button>} />
    </Section>
  );
}

function PeripheralsTab() {
  const [{ features }] = useSettings();
  return (
    <Section title="PC & peripherals" titleHidden>
      {window.api.platform === "win32" && <PcModeRow />}
      <ShutdownRow />
      {features.lights && window.api.platform === "win32" && <RgbRow />}
      {features.lights && window.api.platform === "win32" && <RgbRelayRow />}
      {features.lights && window.api.platform === "darwin" && <RgbRemoteRow />}
      {features.keyboard && <HostAppsRow />}
      <PhoneRow />
      <HomeHelperRow />
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Notifications

const notificationResultCopy: Record<NotificationTestResult, string> = {
  shown: "Your system reported showing the test. If you did not see a banner, check Notification Center.",
  failed: "The system could not show the test notification.",
  unsupported: "Native notifications are unavailable in this environment.",
  unconfirmed: "The system did not confirm the test notification.",
};

const UNSIGNED_MAC_NOTE = " On macOS, unsigned builds may not show native notifications.";

function NotificationTest() {
  const go = useNavigate();
  const [{ features: { cleanup } }] = useSettings();
  const macNote = window.api.platform === "darwin" ? UNSIGNED_MAC_NOTE : "";
  const send = useAction(() => window.api.sendTestNotification(), {
    loadingMessage: "Sending the test notification…",
    resolve: (result: NotificationTestResult) =>
      result === "shown"
        ? { state: "success", message: notificationResultCopy.shown }
        : { state: result === "failed" ? "error" : "warning", message: notificationResultCopy[result] + macNote },
    reject: () => ({ state: "error", message: notificationResultCopy.failed + macNote }),
  });

  return (
    <SettingsRow
      icon={<BellRing />}
      title="Test notification"
      description={wrap(cleanup ? "Saved weekly WSL reviews are available even without a system notification." : "Checks that your system shows them.")}
      control={
        <>
          {cleanup && <Button size="sm" variant="ghost" onClick={() => go("storage")}>Open Cleanup</Button>}
          <Button size="sm" variant="outline" state={send.buttonState} loadingLabel="Sending…" successLabel="Sent" onClick={() => void send.run()}>
            Send a test notification
          </Button>
        </>
      }
    >
      {send.state !== "idle" ? <ResultLine state={send.state} message={send.message} variant="filled" /> : null}
    </SettingsRow>
  );
}

function InlineSlider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <Slider.Root value={value} min={min} max={max} onValueChange={(next) => onChange(Array.isArray(next) ? (next[0] ?? value) : next)} aria-label={label}>
      <Slider.Control className="flex h-5 w-full items-center">
        <Slider.Track className="h-1.5 w-full rounded-full bg-[var(--inset)]">
          <Slider.Indicator className="rounded-full bg-[var(--accent)]" />
          <Slider.Thumb className="size-[18px] rounded-full bg-white shadow-[0_1px_3px_oklch(0_0_0/0.45)] outline-none transition-shadow duration-[var(--dur-fast)] hover:shadow-[0_0_0_5px_oklch(0.62_0.24_285/0.25)] focus-visible:shadow-[0_0_0_5px_oklch(0.62_0.24_285/0.4)]" />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}

function NotificationsTab() {
  const host = useHostName();
  const [settings, update] = useSettings();
  const { cleanup, devPreview } = settings.features;
  return (
    <Section title="Notifications" titleHidden>
      <SettingsRow
        icon={<WifiOff />}
        title={`${host} unreachable`}
        description={`When SSH to ${host} stops answering.`}
        control={<SwitchControl label={`${host} unreachable`} checked={settings.notifyUnreachable} onChange={(notifyUnreachable) => update({ notifyUnreachable })} />}
      />
      {cleanup && <SettingsRow
        icon={<HardDrive />}
        title="Disk almost full"
        description={wrap("Daily disk warnings and weekly WSL reviews while Elsewhere is running.")}
        control={<SwitchControl label="Disk almost full" checked={settings.notifyDisk} onChange={(notifyDisk) => update({ notifyDisk })} />}
      />}
      {devPreview && <SettingsRow
        icon={<Cable />}
        title="Port can't be forwarded"
        description="A dev server on the host that this Mac couldn't open"
        control={<SwitchControl label="Port can't be forwarded" checked={settings.notifyPorts} onChange={(notifyPorts) => update({ notifyPorts })} />}
      />}
      {cleanup && <SettingsRow
        icon={<Gauge />}
        title="Disk warning"
        description={`Alert when this Mac or ${host} is fuller than this.`}
        control={<span className="min-w-10 text-right text-sm font-semibold tabular-nums text-[var(--text-primary)]">{settings.diskWarn}%</span>}
      >
        <InlineSlider label="Disk warning" value={settings.diskWarn} min={50} max={95} onChange={(diskWarn) => update({ diskWarn })} />
      </SettingsRow>}
      <NotificationTest />
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Appearance

function AppearanceTab() {
  const [settings, update] = useSettings();
  const reset = useAction(async () => update(DEFAULT_SETTINGS), { successMessage: "Settings reset." });
  return (
    <Section title="Appearance" titleHidden>
      <SettingsRow
        icon={<LogIn />}
        title="Start at login"
        description="Open Elsewhere when you sign in."
        control={<SwitchControl label="Start at login" checked={settings.startAtLogin} onChange={(startAtLogin) => update({ startAtLogin })} />}
      />
      <SettingsRow
        icon={<PanelTop />}
        title="Show in the menu bar"
        description="Keep the Elsewhere icon in the menu bar."
        control={<SwitchControl label="Show in the menu bar" checked={settings.showInMenuBar} onChange={(showInMenuBar) => update({ showInMenuBar })} />}
      />
      <SettingsRow
        icon={<AppWindow />}
        title="Keep running when the window is closed"
        description={wrap("Hides the Dock icon and keeps forwarding ports from the menu bar. Right-click the menu bar icon to quit.")}
        disabled={!settings.showInMenuBar}
        control={
          <SwitchControl
            label="Keep running when the window is closed"
            checked={settings.runInBackground}
            onChange={(runInBackground) => update({ runInBackground })}
            disabled={!settings.showInMenuBar}
          />
        }
      />
      <SettingsRow
        icon={<EyeOff />}
        title="Hide from the Dock"
        description={wrap("Elsewhere lives only in the menu bar, even while its window is open. Open and quit it from the menu bar icon.")}
        disabled={!settings.showInMenuBar}
        control={<SwitchControl label="Hide from the Dock" checked={settings.hideFromDock} onChange={(hideFromDock) => update({ hideFromDock })} disabled={!settings.showInMenuBar} />}
      />
      <SettingsRow icon={<Palette />} title="Appearance" description="The window theme." control={<span className="text-sm text-[var(--text-secondary)]">Forest</span>} />
      <SettingsRow
        icon={<RotateCcw />}
        title="Reset to defaults"
        description="Turn every setting back to how Elsewhere starts."
        control={
          <Button size="sm" variant="outline" state={reset.buttonState} loadingLabel="Resetting…" successLabel="Reset" onClick={() => void reset.run()}>
            Reset to defaults
          </Button>
        }
      >
        {reset.state !== "idle" ? <ResultLine state={reset.state} message={reset.message} /> : null}
      </SettingsRow>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------

/** Under every tab, so nobody has to look for it. A build made outside a release has no version number. */
function AppVersion() {
  const version = useAppVersion();
  const next = useNewVersion();
  const go = useNavigate();
  return (
    <p className="mt-6 min-h-4 pb-2 text-center text-xs text-[var(--text-secondary)] select-text">
      {version && (version === "0.0.0" ? "Elsewhere, development build" : `Elsewhere ${version}`)}
      {next && <> · <button type="button" className="cursor-default underline underline-offset-2 hover:text-[var(--text-primary)]" onClick={() => go("update")}>{`Update to ${next.version}`}</button></>}
    </p>
  );
}

/** Brings a tab's content in from the side it was picked on (TabsContent fades it). */
function TabSlide({ direction, children }: { direction: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return children;
  return (
    <motion.div initial={{ transform: `translateX(${direction * 20}px)` }} animate={{ transform: "translateX(0px)" }} transition={{ duration: 0.25, ease: EASE_OUT }}>
      {children}
    </motion.div>
  );
}

export function SettingsView() {
  const [{ tab, direction }, setPage] = useState<{ tab: SettingsTab; direction: number }>({ tab: "Connection", direction: 0 });
  const setTab = (next: SettingsTab) => setPage({ tab: next, direction: TABS.indexOf(next) > TABS.indexOf(tab) ? 1 : -1 });

  return (
    <div className="h-full overflow-y-auto">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Settings" className="settings-tabs">
          {TABS.map((label) => (
            <TabsTrigger key={label} value={label}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="Connection" className="settings-stack">
          <TabSlide direction={direction}><ConnectionTab /></TabSlide>
        </TabsContent>
        <TabsContent value="Features" className="settings-stack">
          <TabSlide direction={direction}><FeaturesTab /></TabSlide>
        </TabsContent>
        <TabsContent value="PC & Peripherals" className="settings-stack">
          <TabSlide direction={direction}><PeripheralsTab /></TabSlide>
        </TabsContent>
        <TabsContent value="Notifications" className="settings-stack">
          <TabSlide direction={direction}><NotificationsTab /></TabSlide>
        </TabsContent>
        <TabsContent value="Appearance" className="settings-stack">
          <TabSlide direction={direction}><AppearanceTab /></TabSlide>
        </TabsContent>
      </Tabs>
      <AppVersion />
    </div>
  );
}
