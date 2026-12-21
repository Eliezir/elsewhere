import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Cpu, HardDrive, Monitor, Mouse, Power, Rainbow, ShieldCheck, X } from "lucide-react";
import { Projects } from "@/components/Projects";
import { useLinkStatus, useVmSnapshot } from "@/data/hooks";
import { formatDiskGb } from "@/lib/format";
import { useSettings } from "@/lib/settings";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionLabels, connectionState, lastReading } from "@/lib/connection";
import { useNavigate } from "@/lib/nav-context";
import { Button } from "@/components/motion/button/base";
import { PowerControls } from "@/components/PowerControls";
import { useGamingMode } from "@/lib/useGamingMode";
import { GamingModeCard } from "@/components/GamingModeCard";
import { RgbRemoteCard } from "@/components/RgbRemoteCards";
import { RgbCard } from "@/components/RgbCard";
import { LanMouseQuick } from "@/components/LanMouseQuick";
import { ConnectionAccordion } from "@/components/ConnectionAccordion";
import { AreaChart } from "@/components/charts";
import { Tile } from "@/components/Tile";
import { useOverviewModel } from "./overview/model";

function Inspect({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return <dialog ref={ref} className="inspector" aria-label={title} onCancel={close}>
    <div className="panel-head"><h2>{title}</h2><Button size="icon" variant="secondary" aria-label="Close" onClick={close}><X size={18} /></Button></div>
    {children}
  </dialog>;
}

function Activity() {
  const model = useOverviewModel();
  const vm = model.vm;
  return <>
    <ConnectionAccordion model={model} />
    {vm && <Tile title="Recent activity">
      <p>{vm.cores} cores · {vm.memUsedGb} of {vm.memTotalGb} GB RAM used</p>
      {vm.loadSeries.length >= 2 ? <div className="h-32"><AreaChart values={vm.loadSeries} /></div> : <p>Collecting CPU samples…</p>}
    </Tile>}
  </>;
}

export function OverviewView() {
  const [settings] = useSettings();
  const host = activeOf(settings);
  const link = useLinkStatus();
  const state = connectionState(host, link);
  const pc = hostKind(host) === "pc";
  const online = state === "ok";
  const modeControl = useGamingMode();
  const { gaming, stopping } = modeControl;
  const mode = stopping ? "Stopping…" : gaming ? "Game requested" : online ? "WSL online" : "Unknown";
  const go = useNavigate();
  const [panel, setPanel] = useState<string | null>(null);
  const snapshot = useVmSnapshot(online);
  const data = online && snapshot.data?.reachable ? snapshot.data : null;
  const vm = data?.health;
  const disk = vm && vm.diskTotalGb > 0 ? vm : null;
  const target = { host: host.host.trim(), user: host.user.trim() };
  const { data: review } = useQuery({
    queryKey: ["weekly-cleanup-review", target.host, target.user],
    queryFn: () => window.api.getWeeklyCleanupReview({ target }),
    enabled: pc && state !== "empty", retry: false, refetchInterval: 60_000,
  });
  const candidates = review?.caches.filter(c => c.state === "measured" && c.bytes > 0).length;
  const quick = [
    { icon: Power, name: "Power", hint: "Power and wake controls" },
    { icon: Rainbow, name: "OpenRGB", hint: "Lighting profiles" },
    { icon: Mouse, name: "Lan Mouse", hint: "Keyboard and mouse" },
  ];
  const metrics = [
    { icon: ShieldCheck, name: "SSH", value: state === "empty" ? "Not set up" : data?.latencyMs != null ? data.latencyMs + " ms" : connectionLabels[state], onClick: () => state === "ok" ? setPanel("Connection") : go("settings") },
    { icon: Cpu, name: "CPU", value: vm ? vm.cpu + "%" : "—", onClick: () => setPanel("Activity") },
    { icon: HardDrive, name: pc ? "WSL disk" : "Disk", value: disk ? Math.round(disk.diskUsedGb / disk.diskTotalGb * 100) + "%" : "—", onClick: () => go("storage") },
    { icon: Monitor, name: pc ? "PC mode" : "Host", value: state === "empty" ? "Add a host" : pc ? mode : host.name, onClick: () => pc ? setPanel("PC mode") : go("settings") },
  ];
  return <div className="page-scroll home">
    <div className="home-first">
      <Projects compact />
      <section className="cleanup-card">
        <div className="panel-head"><h2>Cleanup</h2><HardDrive size={23} /></div>
        <strong>{disk ? formatDiskGb(disk.diskTotalGb - disk.diskUsedGb) + " free" : state === "empty" ? "Local storage" : "Space unknown"}</strong>
        {disk ? <>
          <p>{formatDiskGb(disk.diskTotalGb)} total {pc ? "in WSL" : ""}</p>
          <meter aria-label="Disk used or reserved" value={disk.diskUsedGb} max={disk.diskTotalGb} />
        </> : <>
          <p>{online ? "Waiting for a disk reading." : state === "empty" ? "Free space in WSL shows here once your PC is added." : "Open storage to review available disks."}</p>
          <div className={"meter-ghost" + (online ? " meter-ghost-busy" : "")} aria-hidden><span /></div>
        </>}
        <div className="cleanup-review">
          <span>{review && pc ? candidates + " caches to review" : pc ? "Review WSL caches" : "Review disk usage"}</span>
          <small>{review && pc ? "Last review " + lastReading(review.at) : "Nothing is deleted automatically."}</small>
        </div>
        <Button variant="secondary" onClick={() => go("storage")}>Review storage <ArrowUpRight size={16} /></Button>
      </section>
    </div>
    <div className="home-metrics">{metrics.map(({ icon: Icon, name, value, onClick }) =>
      <button key={name} onClick={onClick}><Icon size={18} /><span>{name}</span><strong title={value}>{value}</strong><ChevronRight size={16} /></button>)}</div>
    <section className="quick"><div className="panel-head"><h2>Shortcuts</h2>
      {vm && <small>Updated {lastReading(snapshot.dataUpdatedAt)}</small>}</div>
      {pc ? <div className="home-actions">{quick.map(({ icon: Icon, name, hint }) =>
        <button key={name} onClick={() => setPanel(name)}><Icon size={22} /><span>{name}<small>{hint}</small></span><ChevronRight size={18} /></button>)}</div>
        : <Button variant="secondary" onClick={() => go("settings")}>Configure a PC for power, RGB and Lan Mouse</Button>}
    </section>
    {panel && <Inspect title={panel} close={() => { setPanel(null); if (modeControl.step.kind !== "working") modeControl.setStep({ kind: "idle" }); }}>
      {panel === "Power" && <PowerControls />}
      {panel === "PC mode" && <GamingModeCard control={modeControl} />}
      {panel === "OpenRGB" && (window.api.platform === "win32" ? <RgbCard index={0} /> : <RgbRemoteCard index={0} />)}
      {panel === "Lan Mouse" && <LanMouseQuick />}
      {(panel === "Activity" || panel === "Connection") && <Activity />}
    </Inspect>}
  </div>;
}
