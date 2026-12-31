import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Gauge, HardDrive, Monitor, Moon, Mouse, Power, Rainbow, ShieldCheck } from "lucide-react";
import { Projects } from "@/components/Projects";
import { useLanMouse, useLinkStatus, useVmSnapshot } from "@/data/hooks";
import { formatDiskGb } from "@/lib/format";
import { useSettings } from "@/lib/settings";
import { activeOf, hostKind } from "@/lib/hosts";
import { clockTime, connectionLabels, connectionState, lastReading } from "@/lib/connection";
import { useNavigate } from "@/lib/nav-context";
import { Button } from "@/components/controls";
import { SkeletonBar, useToast } from "@/components/ui";
import { FinishShutdown } from "@/components/FinishShutdown";
import { PowerControls } from "@/components/PowerControls";
import { useGamingMode } from "@/lib/useGamingMode";
import { GamingModeCard } from "@/components/GamingModeCard";
import { RgbRemoteCard } from "@/components/RgbRemoteCards";
import { RgbCard } from "@/components/RgbCard";
import { LanMouseQuick } from "@/components/LanMouseQuick";
import { ConnectionAccordion } from "@/components/ConnectionAccordion";
import { AreaChart, Meter } from "@/components/charts";
import { cn } from "@/lib/utils";
import { SwapText } from "@/components/projects/motion";
import { useOverviewModel } from "./overview/model";
import { Panel, ShortcutTile, StatusTile } from "./overview/parts";

type PanelId = "Connection" | "PC mode" | "Power" | "OpenRGB" | "Lan Mouse";

const PANEL_COPY: Record<PanelId, string> = {
  Connection: "SSH over Tailscale, and what the PC is doing.",
  "PC mode": "Switch the PC between dev work and games.",
  Power: "Sleep, shut down, restart or wake the PC.",
  OpenRGB: "Lighting profiles on the PC.",
  "Lan Mouse": "Share this Mac's keyboard and mouse with the PC.",
};

/** Connection details plus the CPU and memory readings that used to sit on their own tile. */
function ConnectionPanel() {
  const model = useOverviewModel();
  const vm = model.vm;
  return (
    <div className="flex flex-col gap-3">
      <ConnectionAccordion model={model} />
      {vm && (
        <section aria-label="Recent activity" className="flex flex-col gap-2 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] p-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">Recent activity</span>
            <span className="text-xs tabular-nums text-[var(--text-secondary)]">
              <SwapText value={`CPU ${vm.cpu}%`} />
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">{vm.cores} cores · {vm.memUsedGb} of {vm.memTotalGb} GB RAM used</p>
          {vm.loadSeries.length >= 2
            ? <div className="h-28 text-[var(--text-primary)]"><AreaChart values={vm.loadSeries} /></div>
            : <p className="text-xs text-[var(--text-secondary)]">Collecting CPU samples…</p>}
        </section>
      )}
    </div>
  );
}

export function OverviewView() {
  const [settings] = useSettings();
  const { features } = settings;
  const host = activeOf(settings);
  const link = useLinkStatus();
  const state = connectionState(host, link);
  const pc = hostKind(host) === "pc";
  const online = state === "ok";
  const modeControl = useGamingMode();
  const { gaming, stopping, step } = modeControl;
  const go = useNavigate();
  const toast = useToast();
  const [panel, setPanel] = useState<PanelId | null>(null);
  const snapshot = useVmSnapshot(online);
  const data = online && snapshot.data?.reachable ? snapshot.data : null;
  const vm = data?.health;
  const disk = vm && vm.diskTotalGb > 0 ? vm : null;
  const diskLoading = online && snapshot.isPending;
  const target = { host: host.host.trim(), user: host.user.trim() };
  const review = useQuery({
    queryKey: ["weekly-cleanup-review", target.host, target.user],
    queryFn: () => window.api.getWeeklyCleanupReview({ target }),
    enabled: features.cleanup && pc && state !== "empty", retry: false, refetchInterval: 60_000,
  });
  const lanMouse = useLanMouse(features.keyboard);
  const candidates = review.data?.caches.filter((c) => c.state === "measured" && c.bytes > 0).length;

  // Gaming mode can finish after its panel is closed: report the outcome in a toast.
  const lastStep = useRef(step.kind);
  useEffect(() => {
    const before = lastStep.current;
    lastStep.current = step.kind;
    if (before !== "working") return;
    if (step.kind === "idle" && (stopping || gaming)) toast.success(`Gaming mode started on ${host.name}`, { description: "WSL and Lan Mouse are stopping. The PC goes offline shortly." });
    else if (step.kind === "error" && panel !== "PC mode") toast.error("Gaming mode didn't start", { description: step.message, action: { label: "Open PC mode", onClick: () => setPanel("PC mode") } });
  }, [step, stopping, gaming, host.name, panel, toast]);

  const modeLabel = stopping ? "Stopping…" : gaming ? "Gaming" : state === "asleep" ? "Asleep" : online ? "Dev mode" : "Unknown";
  const sshValue = state === "ok" ? "Connected" : state === "empty" ? "Not set up" : state === "approval" ? "Needs approval" : state === "asleep" ? (link.sleep?.state === "probably" ? "Probably asleep" : "Asleep") : state === "offline" ? "No response" : connectionLabels[state];
  const sleepAt = link.sleep?.at ?? null;
  const sshDetail = state === "empty" ? "Add a PC in Settings" : state === "asleep" ? (sleepAt === null ? "Wake it to connect" : "Since " + clockTime(sleepAt)) : online && link.sleep?.state === "soon" ? "Going to sleep in under a minute" : data?.latencyMs != null ? `${host.name} · ${data.latencyMs} ms` : host.name;
  const lanHint = lanMouse.data?.active ? "Keyboard and mouse on the PC" : lanMouse.data?.running ? "Session inactive" : "Closed on this Mac";

  // Keep the last panel's content while the panel animates out.
  const lastPanel = useRef<PanelId>("Power");
  if (panel) lastPanel.current = panel;
  const shown = panel ?? lastPanel.current;

  const close = () => {
    setPanel(null);
    if (modeControl.step.kind !== "working") modeControl.setStep({ kind: "idle" });
  };

  return (
    <div className="page-scroll home">
      {(features.devPreview || features.cleanup) && <div className={cn("home-first", !(features.devPreview && features.cleanup) && "home-first-alone")}>
        {features.devPreview && <Projects />}
        {features.cleanup && <section data-tour="cleanup" className="cleanup-card" aria-labelledby="home-cleanup-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-cleanup-title" className="home-heading !text-white">Cleanup</h2>
            <HardDrive size={20} aria-hidden className="text-[var(--frame-muted)]" />
          </div>
          {diskLoading ? (
            <div className="flex flex-col gap-2.5 py-1" aria-hidden>
              <SkeletonBar width="62%" height={26} className="!bg-white/15" />
              <SkeletonBar height={8} radius={999} className="!bg-white/15" />
              <SkeletonBar width="45%" height={10} className="!bg-white/15" />
            </div>
          ) : (
            <>
              <strong className="cleanup-hero">
                <SwapText value={disk ? formatDiskGb(disk.diskTotalGb - disk.diskUsedGb) + " free" : state === "empty" ? "Local storage" : "Space unknown"} />
              </strong>
              {disk ? <>
                <Meter label="Disk used or reserved" value={(disk.diskUsedGb / disk.diskTotalGb) * 100} color="var(--frame-accent)" track="#ffffff26" height={8} />
                <p><SwapText value={`${formatDiskGb(disk.diskUsedGb)} of ${formatDiskGb(disk.diskTotalGb)} used${pc ? " in WSL" : ""}`} /></p>
              </> : <>
                <div className="meter-ghost" aria-hidden><span /></div>
                <p>{online ? "Waiting for a disk reading." : state === "empty" ? "Free space in WSL shows here once your PC is added." : "Open Cleanup to review available disks."}</p>
              </>}
            </>
          )}
          <div className="cleanup-review">
            {pc && review.isLoading ? (
              <span className="flex flex-col gap-1.5" aria-hidden>
                <SkeletonBar width="55%" height={11} className="!bg-white/15" />
                <SkeletonBar width="40%" height={9} className="!bg-white/15" />
              </span>
            ) : <>
              <span>{review.data && pc ? `${candidates} ${candidates === 1 ? "cache" : "caches"} to review` : pc ? "Review WSL caches" : "Review disk usage"}</span>
              <small>{review.data && pc ? "Last review " + lastReading(review.data.at) : "Nothing is deleted automatically."}</small>
            </>}
          </div>
          <button type="button" className="cleanup-cta ui-pressable" onClick={() => go("storage")}>
            Review space <ArrowUpRight size={15} aria-hidden />
          </button>
        </section>}
      </div>}

      <div className={cn("grid gap-3 max-[760px]:grid-cols-1", features.cleanup ? "grid-cols-3" : "grid-cols-2")}>
        <StatusTile
          icon={state === "asleep" ? <Moon aria-hidden /> : <ShieldCheck aria-hidden />}
          label="SSH connection"
          value={sshValue}
          detail={sshDetail}
          loading={state === "checking"}
          title={state === "empty" ? "Open Settings" : state === "asleep" ? "Wake options" : "Connection details"}
          onClick={() => (state === "empty" ? go("settings") : setPanel(state === "asleep" ? "Power" : "Connection"))}
        />
        {features.cleanup && <StatusTile
          icon={<HardDrive aria-hidden />}
          label={pc ? "WSL disk" : "Disk"}
          value={disk ? `${formatDiskGb(disk.diskTotalGb - disk.diskUsedGb)} free` : online ? "No reading" : "—"}
          detail={disk ? `${formatDiskGb(disk.diskTotalGb)} total · ${Math.round((disk.diskUsedGb / disk.diskTotalGb) * 100)}% used` : "Open Cleanup"}
          loading={diskLoading || state === "checking"}
          title="Open Cleanup"
          onClick={() => go("storage")}
        />}
        {pc && features.gaming ? (
          <StatusTile
            icon={<Monitor aria-hidden />}
            label="PC mode"
            value={modeLabel}
            detail={gaming ? "SSH is off until the PC restarts" : stopping ? "The PC goes offline shortly" : state === "asleep" ? "Wake it to change the mode" : "Gaming mode frees memory"}
            loading={state === "checking"}
            title="PC mode"
            tour="gaming"
            onClick={() => setPanel("PC mode")}
          />
        ) : (
          <StatusTile
            icon={<Gauge aria-hidden />}
            label="Host"
            value={state === "empty" ? "Add a host" : host.name}
            detail={vm ? `CPU ${vm.cpu}% · ${vm.cores} cores` : "Connection settings"}
            loading={state === "checking"}
            title={state === "empty" ? "Open Settings" : "Connection details"}
            onClick={() => (state === "empty" ? go("settings") : setPanel("Connection"))}
          />
        )}
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="home-shortcuts-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="home-shortcuts-title" className="home-heading">Shortcuts</h2>
          {vm && <small className="text-xs text-[var(--text-secondary)]">Updated {lastReading(snapshot.dataUpdatedAt)}</small>}
        </div>
        {pc ? (
          <div className={cn("grid gap-3 max-[760px]:grid-cols-1", ["grid-cols-1", "grid-cols-2", "grid-cols-3"][Number(features.lights) + Number(features.keyboard)])}>
            <ShortcutTile icon={<Power />} name="Power" hint="Sleep, restart, wake" tour="power" onClick={() => setPanel("Power")} />
            {features.lights && <ShortcutTile icon={<Rainbow />} name="RGB" hint="OpenRGB profiles" tour="lights" tone="amber" onClick={() => setPanel("OpenRGB")} />}
            {features.keyboard && <ShortcutTile icon={<Mouse />} name="Lan Mouse" hint={lanHint} tour="keyboard" tone="blue" onClick={() => setPanel("Lan Mouse")} />}
            <div className="col-span-full" data-tour="finish"><FinishShutdown host={host.host} user={host.user} name={host.name || "the PC"} /></div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-[14px] border border-dashed border-[var(--hairline)] px-4 py-3">
            <p className="text-[13px] text-[var(--text-secondary)]">Power, RGB and Lan Mouse work with a Windows PC.</p>
            <Button size="sm" variant="primary" onClick={() => go("settings")}>Add a PC</Button>
          </div>
        )}
      </section>

      <Panel title={shown} description={PANEL_COPY[shown]} open={panel !== null} onClose={close}>
        {shown === "Power" && <PowerControls />}
        {shown === "PC mode" && <GamingModeCard control={modeControl} />}
        {shown === "OpenRGB" && (window.api.platform === "win32" ? <RgbCard index={0} /> : <RgbRemoteCard index={0} />)}
        {shown === "Lan Mouse" && <LanMouseQuick />}
        {shown === "Connection" && <ConnectionPanel />}
      </Panel>
    </div>
  );
}
