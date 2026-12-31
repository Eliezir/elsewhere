import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { VmTargetSchema, type VmStorage } from "@vmc/shared";
import { useEffect, useState } from "react";
import { AlertTriangle, Folder, Laptop, Monitor, PlugZap } from "lucide-react";
import { Meter } from "@/components/charts";
import { Button } from "@/components/controls";
import { ResultLine, Section, SettingsRow, SkeletonBar, SkeletonGroup, SkeletonRow, useAction } from "@/components/ui";
import { ROW_CLASS, StaggerItem, SwapText, useFirstLoad } from "@/components/projects/motion";
import { useNavigate } from "@/lib/nav-context";
import { useHostStorage, useMacStorage } from "@/data/hooks";
import { formatBytes } from "@/lib/format";
import { activeOf, enabledProfiles, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { ComputerCleanup } from "@/components/cleanup/ComputerCleanup";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { NpmMaintenanceCard } from "./NpmMaintenanceCard";
import { changeOver, formatChange, homeRelative, loadHistory, recordSample, saveHistory, type StorageSample } from "@/lib/storageHistory";

const DAY = 24 * 3600 * 1000;
const TOP = 8;
const GIGABYTE = 1024 ** 3;

function cacheBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : formatBytes(bytes);
}

/* ---------- Free-space hero (Figma 03) ---------- */

/** The storage query is disabled (no valid SSH target), so it will never load on its own. */
function notStarted(query: UseQueryResult<VmStorage>): boolean {
  return query.isPending && query.fetchStatus === "idle";
}

function useStorageHistory(id: string, data: VmStorage | undefined) {
  const [samples, setSamples] = useState<StorageSample[]>(() => loadHistory()[id] ?? []);
  const total = data?.diskTotalBytes ?? 0;
  const used = data?.diskUsedBytes ?? 0;
  useEffect(() => {
    if (!data?.reachable || total === 0) return;
    const next = recordSample(loadHistory(), id, total - used, Date.now());
    saveHistory(next);
    setSamples(next[id] ?? []);
  }, [data, id, total, used]);
  return changeOver(samples, Date.now(), DAY);
}

function HeroSkeleton() {
  return (
    <div className="storage-hero" aria-hidden>
      <div className="flex items-center justify-between gap-4">
        <SkeletonBar width={160} height={26} className="!bg-white/15" />
        <SkeletonBar width={140} height={10} className="!bg-white/15" />
      </div>
      <SkeletonBar height={8} radius={999} className="!bg-white/15" />
      <SkeletonBar width={90} height={10} className="!bg-white/15" />
    </div>
  );
}

function FreeSpaceHero({ id, query, pc }: { id: string; query: UseQueryResult<VmStorage>; pc: boolean }) {
  const [settings] = useSettings();
  const data = query.data;
  const day = useStorageHistory(id, data);
  if (notStarted(query)) {
    return (
      <div className={cn(ROW_CLASS, "flex items-center gap-3 px-4 py-3.5")}>
        <span aria-hidden className="grid size-9 place-items-center rounded-[10px] bg-[var(--inset)] text-[var(--accent)]"><PlugZap size={17} /></span>
        <p className="text-[13px] text-[var(--text-secondary)]">Set a valid SSH host and user for this computer in Settings to measure its disk.</p>
      </div>
    );
  }
  if (query.isPending) return <HeroSkeleton />;
  if (query.isError || !data || !data.reachable) {
    return (
      <div className={cn(ROW_CLASS, "flex items-center gap-3 px-4 py-3.5")}>
        <span aria-hidden className="grid size-9 place-items-center rounded-[10px] bg-[var(--status-error-fill)] text-[var(--status-error-text)]">
          <AlertTriangle size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Couldn't measure the disk</div>
          <ResultLine state="error" message={data?.error ?? (query.isError ? "The folder scan stopped before it finished." : "The host did not answer.")} />
        </div>
      </div>
    );
  }
  const total = data.diskTotalBytes;
  const used = data.diskUsedBytes;
  const percent = total > 0 ? Math.round((used / total) * 100) : 0;
  const low = percent >= settings.diskWarn;
  return (
    <div className="storage-hero">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <strong><SwapText value={`${formatBytes(total - used)} free`} /></strong>
        <small className="tabular-nums"><SwapText value={`${formatBytes(used)} used of ${formatBytes(total)}`} /></small>
      </div>
      <Meter label="Disk used" value={percent} color={low ? "#ffbd3a" : "var(--frame-accent)"} track="#ffffff26" height={8} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold">
          <SwapText value={`${percent}% in use`} />
          {low && <span className="rounded-full bg-[#ffbd3a] px-2 py-0.5 text-[11px] text-[var(--frame)]">Running low</span>}
          {day !== null && Math.abs(day) >= GIGABYTE / 10 && (
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium">{`${formatChange(day, formatBytes)} in 24 h`}</span>
          )}
        </span>
        {pc && <small>Space freed in WSL may not show up on the Windows disk.</small>}
      </div>
    </div>
  );
}

/* ---------- Largest folders ---------- */

function LargestFolders({ query }: { query: UseQueryResult<VmStorage> }) {
  const first = useFirstLoad(!query.isPending);
  if (query.isPending && !notStarted(query)) {
    return (
      <SkeletonGroup label="Measuring folders">
        {[0, 1, 2].map((i) => <SkeletonRow key={i} icon={false} control="none" />)}
      </SkeletonGroup>
    );
  }
  const entries = query.data?.reachable ? query.data.entries.slice(0, TOP) : [];
  if (entries.length === 0) return <p className="text-[13px] text-[var(--text-secondary)]">No folder sizes yet. Scan to measure them.</p>;
  const max = entries[0]?.bytes ?? 0;
  return (
    <ul className="divide-y divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4">
      {entries.map((entry, index) => (
        <StaggerItem key={entry.path} index={index} first={first} className="py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-4 text-[13px]">
            <span className="truncate font-mono text-xs" title={entry.path}>{homeRelative(entry.path)}</span>
            <span className="shrink-0 tabular-nums text-[var(--text-secondary)]"><SwapText value={formatBytes(entry.bytes)} /></span>
          </div>
          <Meter value={max === 0 ? 0 : (entry.bytes / max) * 100} height={4} />
        </StaggerItem>
      ))}
    </ul>
  );
}

/* ---------- One computer ---------- */

function RemoteHost({ id, name, host, user, pc, selected }: { id: string; name: string; host: string; user: string; pc: boolean; selected: boolean }) {
  const query = useHostStorage(host, user);
  const target = { host: host.trim(), user: user.trim() };
  const available = VmTargetSchema.safeParse(target).success;
  return (
    <ComputerCleanup
      target={target}
      name={name}
      available={available}
      selected={selected}
      hero={<FreeSpaceHero id={id} query={query} pc={pc} />}
      largest={<LargestFolders query={query} />}
      refresh={() => query.refetch()}
      extra={pc ? <NpmMaintenanceCard key={JSON.stringify([id, target.host, target.user, selected])} input={{ target, profileId: id }} available={available && selected} refresh={async () => { await query.refetch(); }} /> : null}
    />
  );
}

function MacHost() {
  const query = useMacStorage();
  return <ComputerCleanup target={null} name="this Mac" available selected hero={<FreeSpaceHero id="mac" query={query} pc={false} />} largest={<LargestFolders query={query} />} refresh={() => query.refetch()} />;
}

/* ---------- Windows: Elsewhere's own web cache ---------- */

function LocalAppCacheCard() {
  const cache = useQuery({
    queryKey: ["local-app-cache-size"],
    queryFn: () => window.api.getLocalAppCacheSize(),
    retry: false,
  });
  const clear = useAction(() => window.api.clearLocalAppCache(), {
    loadingMessage: "Clearing Elsewhere's web cache…",
    resolve: (result) => {
      switch (result.status) {
        case "cleared": return `Cache cleared. ${cacheBytes(Math.max(0, result.beforeBytes - result.remainingBytes))} less in the app cache after checking. This is not a Windows free-space measurement.`;
        case "cleared-unmeasured": return "Cache cleared, but its new size could not be measured.";
        case "empty": return "The cache is already empty.";
        case "cancelled": return { state: "warning", message: "No cache was cleared." };
        case "busy": return { state: "warning", message: "A cache check is already running." };
        case "unavailable": return { state: "error", message: "The cache could not be checked. No cleanup started." };
        default: return { state: "error", message: "The cache cleanup result could not be verified." };
      }
    },
    reject: () => ({ state: "error", message: "The cache cleanup result could not be verified." }),
    onSettled: () => void cache.refetch(),
  });
  const bytes = cache.data?.status === "ready" ? cache.data.bytes : null;
  return (
    <Section title="This Windows PC" description="Elsewhere's web cache only.">
      <SettingsRow
        icon={<Folder />}
        title="App cache"
        description={bytes === null ? (cache.isPending ? "Measuring…" : "Cache size unavailable.") : `${cacheBytes(bytes)} used. Rebuildable; does not touch npm, pip, other browsers or WSL.`}
        control={
          <Button size="sm" variant="outline" state={clear.buttonState} loadingLabel="Clearing…" successLabel="Cleared" disabled={bytes === null || bytes === 0 || cache.isFetching} onClick={() => void clear.run()}>
            Clear app cache…
          </Button>
        }
      >
        {clear.state !== "idle" ? <ResultLine state={clear.state} message={clear.message} /> : null}
      </SettingsRow>
    </Section>
  );
}

function AddPcRow() {
  const go = useNavigate();
  return (
    <Section title="Space in WSL" description="Clean up package caches and old projects once Elsewhere can reach your PC over SSH.">
      <SettingsRow icon={<PlugZap />} title="Add your PC" description="Elsewhere needs the PC's address and SSH user." control={<Button size="sm" variant="primary" onClick={() => go("settings")}>Add a PC</Button>} />
    </Section>
  );
}

const LOCAL = "local";
/** The computer you last looked at, kept while the app is open. */
let lastComputer: string | null = null;

export function StorageView() {
  const [settings] = useSettings();
  const hosts = enabledProfiles(settings).filter((profile) => profile.host.trim() !== "");
  const active = activeOf(settings).id;
  // The selected host first, so the screen opens on the PC in use.
  const ordered = [...hosts].sort((a, b) => Number(b.id === active) - Number(a.id === active));
  const windows = window.api.platform === "win32";
  const [picked, setPicked] = useState(lastComputer);
  const computers = [...(ordered.length > 0 ? ordered.map((p) => ({ id: p.id, label: p.name, icon: <Monitor size={14} aria-hidden /> })) : [{ id: "add", label: "WSL PC", icon: <Monitor size={14} aria-hidden /> }]),
    { id: LOCAL, label: windows ? "This Windows PC" : "This Mac", icon: <Laptop size={14} aria-hidden /> }];
  const current = computers.find((c) => c.id === picked)?.id ?? computers[0]?.id ?? LOCAL;
  const host = ordered.find((p) => p.id === current);
  return (
    <div className="page-scroll flex flex-col gap-4">
      <Tabs value={current} onValueChange={(id) => { lastComputer = id; setPicked(id); }}>
        <TabsList aria-label="Computer" className="settings-tabs">
          {computers.map((c) => <TabsTrigger key={c.id} value={c.id}><span className="inline-flex items-center gap-1.5">{c.icon}{c.label}</span></TabsTrigger>)}
        </TabsList>
        <TabsContent value={current} className="mt-4">
          {host ? <RemoteHost key={host.id} id={host.id} name={host.name} host={host.host} user={host.user} pc={hostKind(host) === "pc"} selected={active === host.id} />
            : current === LOCAL ? (windows ? <LocalAppCacheCard /> : <MacHost />)
            : <AddPcRow />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
