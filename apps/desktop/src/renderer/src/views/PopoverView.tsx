import { useQueryClient } from "@tanstack/react-query";
import type { DevPreviewCandidate } from "@vmc/shared";
import type { RgbAction } from "@vmc/shared/rgb";
import { ChevronDown, ChevronRight, CircleArrowUp, ExternalLink, HardDrive, Keyboard, Lightbulb, LoaderCircle, Power, RefreshCw, Settings2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { hostSleepText, useHostSleep } from "@/components/AutoSleep";
import { Meter } from "@/components/charts";
import { Button } from "@/components/controls";
import { FinishShutdown } from "@/components/FinishShutdown";
import { LightsSwitch } from "@/components/LightsSwitch";
import { PopoverGamingMode } from "@/components/PopoverGamingMode";
import { PowerControls } from "@/components/PowerControls";
import { pictureOf, placeOf } from "@/components/Backdrop";
import { useProjectsModel, type ProjectsModel } from "@/components/projects/model";
import { Monogram, stateCopy } from "@/components/projects/parts";
import { SwapText } from "@/components/projects/motion";
import { CLIENT_KEY, lightsOutcome, useRemoteStatus, useSelectedPc } from "@/components/RgbRemoteCards";
import { ResultLine, SkeletonBar, useAction } from "@/components/ui";
import { Collapse } from "@/components/ui/Collapse";
import { useLanMouse, useLinkStatus, useNewVersion, useShutdownStatus, useVmSnapshot } from "@/data/hooks";
import { connectionLabel, connectionState } from "@/lib/connection";
import { formatDiskGb } from "@/lib/format";
import { activeOf, hostKind } from "@/lib/hosts";
import type { Destination } from "@/lib/nav";
import { projectIdentity } from "@/lib/preview";
import { useSettings } from "@/lib/settings";
import { useShowing } from "@/lib/theme";
import { cn } from "@/lib/utils";
import mark from "@/assets/retro.png";

const SHARE_MINUTES = 15;
const MAX_PROJECTS = 4;

const open = (section: Destination) => void window.api.openMainWindow(section);

/** Keeps the window as tall as its content. */
function useFittedWindow() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => void window.api.setPopoverHeight(Math.ceil(element.getBoundingClientRect().height)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function RowText({ title, detail }: { title: ReactNode; detail: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[13px] font-semibold leading-snug">{title}</span>
      <span className="block text-[11.5px] leading-snug text-[var(--text-secondary)]">{detail}</span>
    </span>
  );
}

/** Only outcomes that need reading. Success already shows in the row itself. */
function Problem({ action }: { action: { state: string; message?: ReactNode } }) {
  if (action.state !== "error" && action.state !== "warning") return null;
  return <div className="border-none px-3 pb-2"><ResultLine state={action.state} message={action.message} /></div>;
}

function ProjectRow({ project, model }: { project: DevPreviewCandidate; model: ProjectsModel }) {
  const identity = projectIdentity(project);
  const preview = useAction(() => model.openPreview(project), {
    resolve: (result) => (result.status === "opened" ? "Opened." : { state: "error", message: result.message }),
  });
  return (
    <li>
      <button type="button" className="tray-row" aria-busy={preview.busy || undefined} aria-label={`Open preview for ${identity.name} on port ${project.port}`} onClick={() => { if (!preview.busy) void preview.run(); }}>
        <Monogram project={project} />
        <RowText title={identity.name} detail={<span className="block truncate font-mono" title={project.cwd}>{identity.ref}</span>} />
        <code className="font-mono text-[11.5px] text-[var(--text-secondary)]">:{project.port}</code>
        {preview.busy ? <LoaderCircle size={14} className="animate-spin" aria-hidden /> : <ExternalLink size={14} aria-hidden />}
      </button>
      <Problem action={preview} />
    </li>
  );
}

function Previews({ model }: { model: ProjectsModel }) {
  const { phase } = model;
  const projects = phase.kind === "ready" ? phase.projects : [];
  return (
    <section aria-labelledby="tray-running">
      <div className="tray-title">
        <h2 id="tray-running">Running projects</h2>
        {projects.length > MAX_PROJECTS && <button type="button" className="ui-pressable flex items-center gap-0.5 rounded-full px-1 text-[var(--accent)]" onClick={() => open("devPreview")}>{`All ${projects.length}`}<ChevronRight size={13} aria-hidden /></button>}
      </div>
      <div className="tray-group mt-1">
        {phase.kind === "ready" ? <ul className="divide-y divide-[var(--hairline)]">{projects.slice(0, MAX_PROJECTS).map((p) => <ProjectRow key={p.port} project={p} model={model} />)}</ul>
          : phase.kind === "scanning" || phase.kind === "checking" ? <div className="tray-row" aria-label="Looking for running projects"><SkeletonBar width={30} height={30} radius={9} /><span className="flex flex-1 flex-col gap-2"><SkeletonBar width="45%" height={10} /><SkeletonBar width="30%" height={8} /></span></div>
          : <p className="px-3 py-3 text-[12px] text-[var(--text-secondary)]">{phase.kind === "failed" ? phase.message : "Nothing running in WSL."}</p>}
      </div>
    </section>
  );
}

function KeyboardRow({ name }: { name: string }) {
  const client = useQueryClient();
  const share = useLanMouse();
  const on = share.data?.active === true;
  const left = share.data?.backAt ? Math.max(1, Math.ceil((share.data.backAt - Date.now()) / 60_000)) : null;
  const toggle = useAction(async () => {
    const result = await window.api.controlLanMouse(on ? { action: "stop" } : { action: "share", minutes: SHARE_MINUTES });
    client.setQueryData(["lan-mouse"], result);
    return result;
  }, { resolve: (result) => (result.error ? { state: "error", message: result.error } : "Done.") });
  return (
    <div>
      <div className="tray-row">
        <Keyboard size={17} aria-hidden />
        <RowText title="Keyboard and mouse" detail={share.data?.running !== true ? "Open Lan Mouse on this Mac first" : on ? `On ${name}${left === null ? "" : `, back in ${left} min`}` : "On this Mac"} />
        <Button size="sm" variant={on ? "primary" : "outline"} state={toggle.buttonState} loadingLabel={on ? "Bringing back…" : "Sending…"} successLabel="Done" disabled={share.data?.running !== true} onClick={() => void toggle.run()}>
          {on ? "Bring back" : `Use for ${SHARE_MINUTES} min`}
        </Button>
      </div>
      <Problem action={toggle} />
    </div>
  );
}

function LightsRow({ profileKey }: { profileKey: string }) {
  const client = useQueryClient();
  const { pairing, paired } = useRemoteStatus(profileKey);
  const lights = useAction(async (type: RgbAction) => {
    const result = await window.api.controlRgbRemote(profileKey, { type });
    client.setQueryData([...CLIENT_KEY, profileKey], result);
    return result;
  }, { resolve: lightsOutcome });
  return (
    <div>
      {pairing && !paired ? (
        <div className="tray-row">
          <Lightbulb size={17} aria-hidden />
          <RowText title="Lights" detail="Not paired yet" />
          <Button size="sm" variant="outline" onClick={() => open("settings")}>Pair</Button>
        </div>
      ) : <LightsSwitch tray last={pairing?.last ?? null} note={pairing ? undefined : "Checking…"} disabled={!paired} onSwitch={lights.run} />}
      <Problem action={lights} />
    </div>
  );
}

/** What the PC will do by itself, and the controls to do it now. */
function PowerRow({ name, host, user, gaming }: { name: string; host: string; user: string; gaming: boolean }) {
  const client = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const watcher = useShutdownStatus(host, user).data;
  const report = useHostSleep().data ?? null;
  // Its own row above shows the one-time shutdown.
  const armed = watcher !== undefined && watcher.state !== "off" && !watcher.once;
  const counting = armed && watcher.state === "counting-down";
  const verb = watcher?.action === "sleep" ? "Sleeps" : "Shuts down";
  const cancel = useAction(async () => {
    const result = await window.api.disarmShutdown({ target: { host: host.trim(), user: user.trim() } });
    if (!result.reachable) throw new Error(result.error ?? `Couldn't reach ${name}.`);
    client.setQueryData(["shutdown-status", host.trim(), user.trim()], result);
  });
  return (
    <div>
      <button type="button" className="tray-row" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Power size={17} aria-hidden />
        <RowText title="Power" detail={
          counting ? <span className="font-semibold text-[var(--status-warning-text)]">{`${verb} in ${watcher.secondsLeft ?? 0} s`}</span>
            : armed ? `${verb} after ${watcher.idleMinutes ?? "a few"} min with WSL idle`
            : report ? hostSleepText(report, name) : "Sleep, restart or shut down"
        } />
        <ChevronDown size={15} aria-hidden className={cn("transition-transform duration-200", expanded && "rotate-180")} />
      </button>
      {armed && (counting || expanded) && (
        <div className="border-none px-3 pb-2.5">
          <Button size="sm" variant={counting ? "primary" : "outline"} state={cancel.buttonState} loadingLabel="Turning off…" successLabel="Off" onClick={() => void cancel.run()}>{counting ? "Keep it on" : watcher.action === "sleep" ? "Turn off idle sleep" : "Turn off idle shutdown"}</Button>
          <Problem action={cancel} />
        </div>
      )}
      <Collapse open={expanded}>
        <div className="flex flex-col gap-3.5 px-3 pb-3 pt-1 text-[13px]">
          <PowerControls compact />
          {gaming && <PopoverGamingMode />}
        </div>
      </Collapse>
    </div>
  );
}

export function PopoverView() {
  const [settings] = useSettings();
  const { features } = settings;
  const next = useNewVersion();
  const profile = activeOf(settings);
  const name = profile.name || "Your PC";
  const link = useLinkStatus();
  const state = connectionState(profile, link);
  const online = state === "ok";
  const pc = hostKind(profile) === "pc";
  const mac = window.api.platform === "darwin";
  const { profileKey } = useSelectedPc();
  const model = useProjectsModel(() => open("settings"));
  const snapshot = useVmSnapshot(online);
  const health = online ? snapshot.data?.health : undefined;
  const disk = health && health.diskTotalGb > 0 ? health : null;
  const latency = online ? snapshot.data?.latencyMs : null;
  const ref = useFittedWindow();
  const place = placeOf(useShowing().scene);
  const refresh = useAction(async () => {
    const next = await window.api.refreshLinkStatus();
    if (next.state === "ok") await Promise.allSettled([snapshot.refetch(), model.canScan ? model.rescan() : null]);
    return next;
  }, { resolve: (next) => (next.state === "ok" ? "Connected." : { state: "warning", message: next.message ?? "Still no response." }) });
  const setup = state === "empty" || state === "approval";
  const copy = stateCopy(model);

  return (
    <div className="tray-window"><main className="tray" ref={ref}>
      <header style={place ? { "--sky": `url("${pictureOf(place, "soft")}")` } as CSSProperties : undefined}>
        <img src={mark} alt="" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate">{state === "empty" ? "Elsewhere" : name}</h1>
          <span role="status"><span className={"dot " + state} /><SwapText value={connectionLabel(state, link) + (latency != null ? ` · ${latency} ms` : "")} /></span>
        </div>
        <button type="button" className="tray-icon ui-pressable" aria-label="Refresh" title="Refresh" aria-busy={refresh.busy || undefined} onClick={() => { if (!refresh.busy) void refresh.run(); }}>
          <RefreshCw size={15} aria-hidden className={refresh.busy ? "animate-spin" : undefined} />
        </button>
        <button type="button" className="tray-icon ui-pressable" aria-label="Settings" title="Settings" onClick={() => open("settings")}><Settings2 size={16} aria-hidden /></button>
      </header>
      <div className="tray-body">
        {online && pc && features.devPreview && <Previews model={model} />}
        {online && (
          <section aria-label="Controls" className="tray-group">
            {pc && mac && features.keyboard && <KeyboardRow name={name} />}
            {mac && profileKey && features.lights && <LightsRow key={profileKey} profileKey={profileKey} />}
            {pc && <FinishShutdown tray host={profile.host} user={profile.user} name={name} />}
            {pc && <PowerRow name={name} host={profile.host} user={profile.user} gaming={features.gaming} />}
            {features.cleanup && <button type="button" className="tray-row" onClick={() => open("storage")}>
              <HardDrive size={17} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-snug">{disk ? `${formatDiskGb(disk.diskTotalGb - disk.diskUsedGb)} free${pc ? " in WSL" : ""}` : snapshot.isPending ? "Reading the disk…" : "Disk reading unavailable"}</span>
                {disk && <span className="mt-1.5 block"><Meter label="Disk used or reserved" value={(disk.diskUsedGb / disk.diskTotalGb) * 100} color="var(--accent)" track="var(--inset)" height={5} /></span>}
              </span>
              <span className="text-[11.5px] text-[var(--text-secondary)]">Clean up</span><ChevronRight size={14} aria-hidden />
            </button>}
          </section>
        )}
        {state === "checking" && <div className="flex flex-col gap-2.5 px-1 py-2" aria-hidden><SkeletonBar width="60%" height={12} /><SkeletonBar width="42%" height={10} /></div>}
        {(state === "offline" || state === "asleep") && <PowerControls compact />}
        {setup && copy && (
          <div className="flex flex-col items-start gap-2 px-1">
            <h2 className="text-sm font-semibold">{copy.title}</h2>
            <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">{copy.body}</p>
            {copy.action && <Button size="sm" variant="primary" onClick={copy.action.run}>{copy.action.label}</Button>}
          </div>
        )}
        <Problem action={refresh} />
        {next && (
          <button type="button" className="tray-row rounded-[14px] bg-[var(--color-muted)]!" onClick={() => open("update")}>
            <CircleArrowUp size={17} aria-hidden />
            <RowText title={`Elsewhere ${next.version} is out`} detail="See how to update" /><ChevronRight size={14} aria-hidden />
          </button>
        )}
      </div>
      <footer><Button className="w-full" variant="outline" onClick={() => open("overview")}>Open Elsewhere</Button></footer>
    </main></div>
  );
}
