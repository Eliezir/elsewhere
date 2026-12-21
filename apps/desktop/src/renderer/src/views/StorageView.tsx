import { useMutation, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { CLEANUP_CACHES, VmTargetSchema, type CacheCleanResult, type CleanupCacheEstimate, type CleanupCacheId, type VmStorage } from "@vmc/shared";
import { useEffect, useState } from "react";
import { Meter } from "@/components/charts";
import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";
import { FolderGhosts, StateCard } from "@/components/StateCard";
import { AlertTriangle, HardDrive, PlugZap } from "lucide-react";
import { useNavigate } from "@/lib/nav-context";
import { useHostStorage, useMacStorage } from "@/data/hooks";
import { formatBytes } from "@/lib/format";
import { activeOf, enabledProfiles, hostKind } from "@/lib/hosts";
import { splitLines, useSettings } from "@/lib/settings";
import { ProjectDependencyInventory } from "./ProjectDependencyInventory";
import { NpmMaintenanceCard } from "./NpmMaintenanceCard";
import { changeOver, formatChange, homeRelative, loadHistory, recordSample, saveHistory, type StorageSample } from "@/lib/storageHistory";

import { weeklyCleanupStatus } from "@/lib/weeklyCleanup";

const DAY = 24 * 3600 * 1000;
const TOP = 8;
const GIGABYTE = 1024 ** 3;

interface CardProps {
  id: string;
  name: string;
  index: number;
  query: UseQueryResult<VmStorage>;
  cleanup?: React.ReactNode;
}

function HostCard({ id, name, index, query, cleanup }: CardProps) {
  const [settings] = useSettings();
  const [samples, setSamples] = useState<StorageSample[]>(() => loadHistory()[id] ?? []);
  const data = query.data;
  const total = data?.diskTotalBytes ?? 0;
  const used = data?.diskUsedBytes ?? 0;

  useEffect(() => {
    if (!data?.reachable || total === 0) return;
    const next = recordSample(loadHistory(), id, total - used, Date.now());
    saveHistory(next);
    setSamples(next[id] ?? []);
  }, [data, id, total, used]);

  const percent = total > 0 ? Math.round((used / total) * 100) : null;
  const low = percent !== null && percent >= settings.diskWarn;
  const entries = (data?.entries ?? []).slice(0, TOP);
  const max = entries[0]?.bytes ?? 0;
  const day = changeOver(samples, Date.now(), DAY);

  return (
    <Tile
      index={index}
      title={name}
      action={
        <Button onClick={() => void query.refetch()} disabled={query.isFetching} className="!py-1">
          {query.isFetching ? "Scanning…" : "Rescan"}
        </Button>
      }
    >
      {data && !data.reachable ? (
        <StateCard tone="error" icon={AlertTriangle} narrow className="ghosts-compact" ghosts={<FolderGhosts />}
          title={`Couldn't measure ${name}`} body={data.error ?? "The host did not answer."}
          action={{ label: "Rescan", run: () => void query.refetch() }} />
      ) : query.isError ? (
        <StateCard tone="error" icon={AlertTriangle} narrow className="ghosts-compact" ghosts={<FolderGhosts />}
          title={`Couldn't measure ${name}`} body="The folder scan stopped before it finished."
          action={{ label: "Rescan", run: () => void query.refetch() }} />
      ) : query.isPending || !data ? (
        <StateCard tone="wait" icon={HardDrive} narrow className="ghosts-compact" ghosts={<FolderGhosts />}
          title="Measuring folders" body="Sizing the largest folders. This takes a moment." />
      ) : (
        <>
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>{`${formatBytes(total - used)} free of ${formatBytes(total)}`}</span>
              <span className="flex items-center gap-1.5">
                {day !== null && Math.abs(day) >= GIGABYTE / 10 && <Pill tone={day < 0 ? "warn" : "ok"}>{`${formatChange(day, formatBytes)} in 24 h`}</Pill>}
                {low && <Pill tone="warn">Running low</Pill>}
                <span>{`${percent}%`}</span>
              </span>
            </div>
            <Meter value={percent ?? 0} color={low ? "var(--warn)" : "var(--accent)"} />
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-white/5 text-[13px]">
            {entries.map((entry) => (
              <li key={entry.path} className="py-2">
                <div className="mb-1.5 flex items-center justify-between gap-4">
                  <span className="truncate">{homeRelative(entry.path)}</span>
                  <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">{formatBytes(entry.bytes)}</span>
                </div>
                <Meter value={max === 0 ? 0 : (entry.bytes / max) * 100} />
              </li>
            ))}
          </ul>
        </>
      )}
      {cleanup}
    </Tile>
  );
}

function MacCard() {
  const query = useMacStorage();
  return <HostCard id="mac" name="This Mac" index={0} query={query} />;
}

function cacheBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : formatBytes(bytes);
}

function CacheReviewRows({ caches, selected, onToggle }: { caches: CleanupCacheEstimate[]; selected?: ReadonlySet<CleanupCacheId>; onToggle?: (id: CleanupCacheId) => void }) {
  return (
    <ul className="mt-2 divide-y divide-[var(--hairline)]">
      {caches.map((cache) => {
        const modifiedAt = cache.state === "measured" && typeof cache.modifiedAtMs === "number" && Number.isFinite(new Date(cache.modifiedAtMs).getTime())
          ? new Date(cache.modifiedAtMs) : null;
        const choosable = onToggle !== undefined && cache.state === "measured" && cache.bytes > 0;
        return (
          <li key={cache.id} className="flex items-center justify-between gap-3 py-2">
            <div className="flex min-w-0 items-start gap-2">
              {choosable && <input type="checkbox" className="mt-0.5 size-4 accent-[var(--forest)]" checked={selected?.has(cache.id) ?? false}
                onChange={() => onToggle(cache.id)} aria-label={`Clean ${CLEANUP_CACHES[cache.id].label}`} />}
              <div className="min-w-0">
                <p>{CLEANUP_CACHES[cache.id].label}</p>
                <code className="break-all text-[var(--text-secondary)]">{CLEANUP_CACHES[cache.id].path}</code>
                <p className="mt-1 text-[var(--text-secondary)]">
                  Last modified: {modifiedAt ? <time dateTime={modifiedAt.toISOString()}>{modifiedAt.toLocaleString()}</time> : "Unknown"}
                </p>
              </div>
            </div>
            <span className="shrink-0 tabular-nums">
              {cache.state === "measured" ? cacheBytes(cache.bytes) : cache.state === "missing" ? "Not found" : "Not measured"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const CLEAN_STATES = { busy: "skipped because it's in use right now", missing: "not found", skipped: "skipped by a safety check", failed: "couldn't be fully cleaned" } as const;

function cleanSummary(result: CacheCleanResult): string {
  if (result.status === "unavailable") return result.reason;
  const freed = result.results.reduce((total, r) => total + (r.state === "cleaned" ? r.freedBytes : 0), 0);
  const notes = result.results.filter((r) => r.state !== "cleaned").map((r) => `${CLEANUP_CACHES[r.id].label} ${CLEAN_STATES[r.state as keyof typeof CLEAN_STATES]}`);
  return [`Freed ${formatBytes(freed)}.`, ...notes.map((n) => n.charAt(0).toUpperCase() + n.slice(1) + ".")].join(" ");
}

/** Review, confirm, then delete the chosen download caches. Nothing runs without the second click. */
function CacheCleanup({ caches, target, onDone }: { caches: CleanupCacheEstimate[]; target: { host: string; user: string }; onDone: () => Promise<void> }) {
  const [selected, setSelected] = useState<Set<CleanupCacheId>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const clean = useMutation({
    mutationFn: () => window.api.cleanWslCaches({ target, ids: [...selected] }),
    onSettled: async () => { setConfirming(false); setSelected(new Set()); await onDone(); },
  });
  const chosen = caches.filter((cache): cache is Extract<CleanupCacheEstimate, { state: "measured" }> => cache.state === "measured" && selected.has(cache.id));
  const total = chosen.reduce((sum, cache) => sum + cache.bytes, 0);
  const toggle = (id: CleanupCacheId) => { clean.reset(); setConfirming(false); setSelected((now) => { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  return (
    <>
      <CacheReviewRows caches={caches} selected={selected} onToggle={clean.isPending ? undefined : toggle} />
      {!confirming && !clean.isPending && (
        <Button className="mt-2" disabled={chosen.length === 0} onClick={() => setConfirming(true)}>
          {chosen.length === 0 ? "Choose caches to clean" : `Review cleanup of ${formatBytes(total)}`}
        </Button>
      )}
      {(confirming || clean.isPending) && (
        <section aria-label="Confirm cache cleanup" className="mt-2 space-y-2 rounded-xl border border-[var(--hairline)] p-3">
          <p className="font-medium">Delete {formatBytes(total)} of download caches in WSL?</p>
          <ul className="list-disc ps-4 text-[var(--text-secondary)]">{chosen.map((cache) => <li key={cache.id}><code>{CLEANUP_CACHES[cache.id].path}</code> · {cacheBytes(cache.bytes)}</li>)}</ul>
          <p className="text-[var(--text-secondary)]">These only hold downloaded packages and build headers. npm, pip and node-gyp download them again when needed, so the next install may take longer. A cache in use right now is skipped.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={clean.isPending} onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="danger" disabled={clean.isPending} onClick={() => clean.mutate()}>{clean.isPending ? "Cleaning…" : `Delete ${formatBytes(total)}`}</Button>
          </div>
        </section>
      )}
      {clean.data && <p role="status" className="mt-2 font-medium">{cleanSummary(clean.data)}</p>}
      {clean.isError && <p role="status" className="mt-2">Cleanup couldn't run. Nothing was confirmed as deleted.</p>}
    </>
  );
}

function LocalAppCacheCard() {
  const cache = useQuery({
    queryKey: ["local-app-cache-size"],
    queryFn: () => window.api.getLocalAppCacheSize(),
    retry: false,
  });
  const clear = useMutation({
    mutationFn: () => window.api.clearLocalAppCache(),
    retry: false,
    onSettled: () => cache.refetch(),
  });
  const bytes = cache.data?.status === "ready" ? cache.data.bytes : null;
  const result = clear.data;
  return (
    <Tile
      index={0}
      title="This Windows PC"
      action={(
        <Button className="!py-1" disabled={bytes === null || bytes === 0 || clear.isPending || cache.isFetching} onClick={() => clear.mutate()}>
          {clear.isPending ? "Checking…" : "Clear app cache…"}
        </Button>
      )}
    >
      <p className="text-xs font-medium">Elsewhere’s web cache only</p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">
        {bytes === null ? cache.isPending ? "Measuring…" : "Cache size unavailable." : `${cacheBytes(bytes)} used.`}{" "}
        This rebuildable cache is on Windows. This action does not clear npm, pip, other browsers, or anything in WSL.
      </p>
      <div className="mt-2 text-xs text-[var(--text-secondary)]" aria-live="polite">
        {result?.status === "cleared" && `Cache cleared. ${cacheBytes(Math.max(0, result.beforeBytes - result.remainingBytes))} less in the app cache after checking. This is not a Windows free-space measurement.`}
        {result?.status === "cleared-unmeasured" && "Cache cleared, but its new size could not be measured."}
        {result?.status === "empty" && "The cache is already empty."}
        {result?.status === "cancelled" && "No cache was cleared."}
        {result?.status === "busy" && "A cache check is already running."}
        {result?.status === "unavailable" && "The cache could not be checked. No cleanup started."}
        {(result?.status === "unverified" || clear.isError) && "The cache cleanup result could not be verified."}
      </div>
    </Tile>
  );
}

function CleanupPreview({ host, user, profileId, selected }: { host: string; user: string; profileId: string; selected: boolean }) {
  const target = { host: host.trim(), user: user.trim() };
  const preview = useQuery({
    queryKey: ["cleanup-preview", target.host, target.user],
    queryFn: () => window.api.getCleanupPreview({ target }),
    enabled: false,
    retry: false,
  });
  const available = VmTargetSchema.safeParse(target).success;
  const review = useQuery({
    queryKey: ["weekly-cleanup-review", target.host, target.user],
    queryFn: () => window.api.getWeeklyCleanupReview({ target }),
    enabled: available,
    retry: false,
    refetchInterval: 60_000,
  });
  const lastReview = review.data ?? null;
  const manualResult = !preview.isFetching && !preview.isError ? preview.data : undefined;
  const latestManual = manualResult !== undefined && preview.dataUpdatedAt >= (lastReview?.at ?? 0);
  const result = latestManual ? manualResult : lastReview ? { status: "ready" as const, caches: lastReview.caches, freeBytes: lastReview.freeBytes } : undefined;
  const checkedAt = latestManual ? preview.dataUpdatedAt : lastReview?.at ?? 0;
  const check = weeklyCleanupStatus(lastReview ? String(lastReview.at) : null, Date.now());
  const checkCaches = async () => {
    await preview.refetch();
    await review.refetch();
  };
  return (
    <section className="mt-4 border-t border-[var(--hairline)] pt-3 text-xs" aria-label="Cleanup preview">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Cleanup preview</h3>
        <Button className="!py-1" disabled={preview.isFetching || !available} onClick={() => void checkCaches()}>
          {preview.isFetching ? "Checking…" : "Check caches"}
        </Button>
      </div>
      <p className="mt-1 text-[var(--text-secondary)]">Reviews known WSL cache folders. Weekly checks run for the active Windows host while Elsewhere is running and disk notifications are on. Nothing is deleted unless you choose caches and confirm.</p>
      <p className="mt-1 text-[var(--text-secondary)]">
        {check.due ? "Weekly check due." : "Weekly check up to date."}{" "}
        {check.lastCheck === null ? "No completed check recorded." : `Last complete check: ${new Date(check.lastCheck).toLocaleString()}.`}
      </p>
      <div className="mt-2" aria-live="polite">
        {preview.isError && !preview.isFetching && <p>Cache check unavailable.</p>}
        {result?.status === "unavailable" && <p>{result.reason}</p>}
        {result?.status === "ready" && (
          <>
            <p className="text-[var(--text-secondary)]">
              Approximate WSL cache usage, not guaranteed free space on the Windows disk. Checked at {new Date(checkedAt).toLocaleString()}.
            </p>
            {result.freeBytes !== null && result.freeBytes !== undefined && (
              <p className="mt-1 text-[var(--text-secondary)]">{formatBytes(result.freeBytes)} free in WSL at the time of this check.</p>
            )}
            <p className="mt-1 text-[var(--text-secondary)]">Folder dates describe the directory itself, and do not verify whether files within it are active.</p>
            {result.caches.every((cache) => cache.state === "missing") && <p className="mt-2">None of the listed cache folders were found.</p>}
            <CacheCleanup caches={result.caches} target={target} onDone={checkCaches} />
          </>
        )}
      </div>
      <NpmMaintenanceCard
        key={JSON.stringify([profileId, target.host, target.user, selected])}
        input={{ target, profileId }}
        available={available && selected}
        refresh={checkCaches}
      />
    </section>
  );
}

function RemoteCard({ id, name, host, user, index, pc, selected, repos }: {
  id: string; name: string; host: string; user: string; index: number; pc: boolean; selected: boolean; repos: string;
}) {
  const query = useHostStorage(host, user);
  const target = { host: host.trim(), user: user.trim() };
  return <HostCard id={id} name={name} index={index} query={query} cleanup={pc ? (
    <>
      <CleanupPreview host={host} user={user} profileId={id} selected={selected} />
      <ProjectDependencyInventory
        target={target}
        profileId={id}
        configured={[...new Set(splitLines(repos).map((root) => root.replace(/\/+$/, "")).filter(Boolean))]}
        available={selected && VmTargetSchema.safeParse(target).success}
      />
    </>
  ) : undefined} />;
}

function AddPcCard() {
  const go = useNavigate();
  return (
    <Tile title="WSL caches" index={1}>
      <StateCard tone="setup" icon={PlugZap} narrow className="ghosts-compact" ghosts={<FolderGhosts rows={4} />}
        title="Add your PC" body="Review npm, pip and node-gyp caches in WSL once Elsewhere can reach your PC over SSH."
        action={{ label: "Add a PC", run: () => go("settings") }} />
    </Tile>
  );
}

export function StorageView() {
  const [settings] = useSettings();
  const hosts = enabledProfiles(settings).filter((profile) => profile.host.trim() !== "");
  const hasPc = hosts.some((profile) => hostKind(profile) === "pc");
  return (
    <div className="page-scroll cleanup-page">
      <div className="panel-head"><h2>Cleanup</h2></div>
      <p className="page-intro">See what takes space on this Mac and in WSL. Nothing is deleted automatically.</p>
      <div className="grid auto-rows-min grid-cols-1 gap-3 lg:grid-cols-2">
      {window.api.platform === "win32" ? <LocalAppCacheCard /> : <MacCard />}
      {!hasPc && <AddPcCard />}
      {hosts.map((profile, index) => (
        <RemoteCard key={profile.id} id={profile.id} name={profile.name} host={profile.host} user={profile.user} index={index + 1} pc={hostKind(profile) === "pc"} selected={activeOf(settings).id === profile.id} repos={profile.vmRepos} />
      ))}
      </div>
    </div>
  );
}
