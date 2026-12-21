import type { NotificationTestResult } from "@vmc/shared";
import { useHostName } from "@/lib/useHost";
import { Button, FIELD, SliderRow, TextField, ToggleRow } from "@/components/controls";
import { ApproveSshButton } from "@/components/ApproveSshButton";
import { ResultLine } from "@/components/ui/ResultLine";
import { useAction } from "@/lib/useAction";
import { HostSwitcher, OtherMachines } from "@/components/HostSwitcher";
import { HostAppsCard } from "@/components/HostAppsCard";
import { RgbRelayCard, RgbRemoteCard } from "@/components/RgbRemoteCards";
import { RgbCard } from "@/components/RgbCard";
import { PcModeSelectionCard } from "@/components/PcModeSelectionCard";
import { ShutdownCard } from "@/components/ShutdownCard";
import { VmTerminalButton } from "@/components/TerminalButtons";
import { Pill, Tile } from "@/components/Tile";
import { useLinkStatus, useVmSnapshot } from "@/data/hooks";
import { useTailscaleControl } from "@/lib/tailscale";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/motion/tabs";
import { connectionLabels, connectionState } from "@/lib/connection";
import { activeOf } from "@/lib/hosts";
import { useNavigate } from "@/lib/nav-context";
import { DEFAULT_SETTINGS, useSettings } from "@/lib/settings";

function StatusRow({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  const color = tone === "ok" ? "text-[var(--ok)]" : tone === "warn" ? "text-[var(--warn)]" : "";
  return (
    <div className="flex justify-between gap-3 text-xs">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className={color}>{value}</span>
    </div>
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

const notificationResultCopy: Record<NotificationTestResult, string> = {
  shown: "Your system reported showing the test. If you did not see a banner, check Notification Center.",
  failed: "The system could not show the test notification.",
  unsupported: "Native notifications are unavailable in this environment.",
  unconfirmed: "The system did not confirm the test notification.",
};

const UNSIGNED_MAC_NOTE = " On macOS, unsigned builds may not show native notifications.";

function NotificationTest() {
  const go = useNavigate();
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
    <div className="space-y-2 pt-2">
      <Button state={send.buttonState} loadingLabel="Sending…" successLabel="Sent" onClick={() => void send.run()}>
        Send a test notification
      </Button>
      <ResultLine state={send.state} message={send.message} />
      <p className="text-xs text-[var(--text-muted)]">
        Saved weekly WSL reviews are available even without a system notification.
      </p>
      <Button variant="ghost" onClick={() => go("storage")}>Open Cleanup</Button>
    </div>
  );
}

export function SettingsView() {
  const host = useHostName();
  const [settings, update] = useSettings();
  const vm = useVmSnapshot();
  const link = useLinkStatus();
  const tailscale = useTailscaleControl();
  const tailscaleLabel = tailscale.needsLogin ? "sign-in needed" : tailscale.connected ? "connected" : tailscale.status === undefined || tailscale.status.state === "unknown" ? "checking" : "disconnected";
  const state = connectionState(activeOf(settings), link);
  const snapshot = state === "ok" ? vm.data : undefined;
  const health = snapshot?.health ?? null;
  const testing = vm.isFetching;

  return (
    <div className="h-full overflow-y-auto">
      <Tabs defaultValue="Connection">
        <TabsList aria-label="Settings" className="settings-tabs">
          {["Connection", "PC & Peripherals", "Notifications", "Appearance"].map(label =>
            <TabsTrigger key={label} value={label}>{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="Connection" className="settings-grid connection-grid">
            <Tile className="col-span-6" title="Connection" action={<Pill tone={snapshot?.reachable ? "ok" : "warn"}>{snapshot?.reachable ? `${host} reachable` : connectionLabels[state]}</Pill>}>
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <HostSwitcher />
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Host address" value={settings.host} onChange={(value) => update({ host: value })} />
                  <TextField label="SSH user" value={settings.user} onChange={(value) => update({ user: value })} />
                </div>
                <div className="space-y-2 rounded-2xl bg-[var(--inset)] px-3.5 py-3">
                  <StatusRow label="Tailscale" value={tailscaleLabel} tone={tailscale.connected ? "ok" : "warn"} />
                  <StatusRow label="SSH" value={snapshot ? (snapshot.reachable ? `connected · ${snapshot.latencyMs ?? "–"} ms` : (snapshot.error ?? "unreachable")) : connectionLabels[state]} tone={snapshot?.reachable ? "ok" : "warn"} />
                  <StatusRow label={`Git on ${host}`} value={health?.gitVersion ?? "unknown"} />
                  <StatusRow label={`Claude Code on ${host}`} value={health ? (health.claudeInstalled ? "installed" : "not found") : "unknown"} tone={health ? (health.claudeInstalled ? "ok" : "warn") : undefined} />
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <Button onClick={() => { void window.api.refreshLinkStatus(); void vm.refetch(); }} disabled={testing}>
                    {testing ? "Testing…" : "Test connection"}
                  </Button>
                  <VmTerminalButton disabled={!snapshot?.reachable} />
                  <Button onClick={() => void window.api.openTailscale()}>Open Tailscale app</Button>
                </div>
                {link.state === "approval" && link.approvalUrl && <ApproveSshButton key={link.approvalUrl} url={link.approvalUrl} />}
              </div>
            <OtherMachines />
            </Tile>
            <Tile className="col-span-6" index={1} title="Tailscale" action={<Pill tone={tailscale.connected ? "ok" : "warn"}>{tailscaleLabel}</Pill>}>
              <div className="flex min-h-0 flex-1 flex-col">
                <ToggleRow
                  label={tailscale.needsLogin ? "Sign in to your tailnet" : "Connected to your tailnet"}
                  hint={tailscale.status?.tailnet ? `${tailscale.status.tailnet}${tailscale.status.selfIp ? ` · this Mac is ${tailscale.status.selfIp}` : ""}` : "Uses the Tailscale app running in the background."}
                  checked={tailscale.connected}
                  disabled={tailscale.busy}
                  onChange={(next) => (next ? tailscale.connect() : tailscale.disconnect())}
                />
                {tailscale.busy && <p className="text-xs text-[var(--text-secondary)]">Working…</p>}
                {tailscale.message && <p className="text-xs leading-relaxed text-[var(--warn)]">{tailscale.message}</p>}
                <div className="mb-1.5 mt-3 text-xs text-[var(--text-secondary)]">{`Devices${tailscale.status?.peers.length ? ` · ${tailscale.status.peers.length}` : ""}`}</div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                  {(tailscale.status?.peers ?? []).map((peer) => (
                    <div key={peer.dnsName || peer.name} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--inset)] px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={`size-2 shrink-0 rounded-full ${tailscale.connected && peer.online ? "bg-[var(--ok)]" : "bg-white/25"}`} />
                        <span className="truncate">{peer.name}</span>
                        {peer.isVm && <Pill tone="ok">Primary</Pill>}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">{`${peer.os ?? ""}${peer.os && peer.ip ? " · " : ""}${peer.ip ?? ""}`}</span>
                    </div>
                  ))}
                  {(tailscale.status?.peers.length ?? 0) === 0 && <p className="text-xs text-[var(--text-muted)]">{tailscale.connected ? "No other devices yet." : "Connect to see the devices on your tailnet."}</p>}
                </div>
              </div>
            </Tile>
            <Tile className="col-span-6" index={2} title="Repositories">
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <RepoField label="On this Mac" hint="One local repository path per line." value={settings.macRepos} onChange={(macRepos) => update({ macRepos })} />
                <RepoField label={`On ${host}`} hint="Extra repositories to list. Projects you move are tracked automatically." value={settings.vmRepos} onChange={(vmRepos) => update({ vmRepos })} />
              </div>
            </Tile>
        </TabsContent>
        <TabsContent value="PC & Peripherals" className="settings-grid">
            <HostAppsCard index={2} />
            <ShutdownCard index={2} />
            {window.api.platform === "win32" && <><PcModeSelectionCard index={3} /><RgbCard index={4} /><RgbRelayCard index={5} /></>}
            {window.api.platform === "darwin" && <RgbRemoteCard index={4} />}
        </TabsContent>
        <TabsContent value="Notifications" className="settings-grid">
          <Tile className="col-span-6" index={3} title="Thresholds">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SliderRow label="Disk warning" hint={`Alert when this Mac or ${host} is fuller than this.`} value={settings.diskWarn} min={50} max={95} onChange={(diskWarn) => update({ diskWarn })} />
            </div>
          </Tile>
          <Tile className="col-span-6" index={4} title="Notifications">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ToggleRow label={`${host} unreachable`} checked={settings.notifyUnreachable} onChange={(notifyUnreachable) => update({ notifyUnreachable })} />
              <ToggleRow label="Disk almost full" hint={`Daily disk warnings and weekly WSL reviews while Elsewhere is running.`} checked={settings.notifyDisk} onChange={(notifyDisk) => update({ notifyDisk })} />
              <ToggleRow label="Port can't be forwarded" hint="A dev server on the host that this Mac couldn't open" checked={settings.notifyPorts} onChange={(notifyPorts) => update({ notifyPorts })} />
              <NotificationTest />
            </div>
          </Tile>
        </TabsContent>
        <TabsContent value="Appearance" className="settings-grid">
          <Tile className="col-span-12" index={5} title="General">
            <div className="flex min-h-0 flex-1 flex-col">
              <ToggleRow label="Start at login" checked={settings.startAtLogin} onChange={(startAtLogin) => update({ startAtLogin })} />
              <ToggleRow label="Show in the menu bar" checked={settings.showInMenuBar} onChange={(showInMenuBar) => update({ showInMenuBar })} />
              <ToggleRow
                label="Keep running when the window is closed"
                hint="Hides the Dock icon and keeps forwarding ports from the menu bar. Right-click the menu bar icon to quit."
                checked={settings.runInBackground}
                onChange={(runInBackground) => update({ runInBackground })}
                disabled={!settings.showInMenuBar}
              />
              <ToggleRow
                label="Hide from the Dock"
                hint="Elsewhere lives only in the menu bar, even while its window is open. Open and quit it from the menu bar icon."
                checked={settings.hideFromDock}
                onChange={(hideFromDock) => update({ hideFromDock })}
                disabled={!settings.showInMenuBar}
              />
              <div className="flex items-center justify-between py-2">
                <span>Appearance</span>
                <span className="text-[var(--text-secondary)]">Forest</span>
              </div>
              <div className="mt-auto flex justify-end">
                <Button onClick={() => update(DEFAULT_SETTINGS)}>Reset to defaults</Button>
              </div>
            </div>
          </Tile>
        </TabsContent>
      </Tabs>
    </div>
  );
}
