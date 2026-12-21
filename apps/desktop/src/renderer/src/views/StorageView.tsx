import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { CLEANUP_CACHES, VmTargetSchema, type CacheCleanOutcome, type CacheCleanResult, type CleanupCacheEstimate, type CleanupCacheId, type VmStorage } from "@vmc/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Folder, FolderSearch, History, LoaderCircle, PlugZap, RefreshCw } from "lucide-react";
import { Meter } from "@/components/charts";
import { Button } from "@/components/controls";
import { Pill } from "@/components/Tile";
import { Checkbox, ResultLine, Section, SettingsRow, SkeletonBar, SkeletonGroup, SkeletonRow, useAction, useToast } from "@/components/ui";
import { Collapse } from "@/components/ui/Collapse";
import { ROW_CLASS, StaggerItem, SwapText, useFirstLoad } from "@/components/projects/motion";
import { useNavigate } from "@/lib/nav-context";
import { useHostStorage, useMacStorage } from "@/data/hooks";
import { formatBytes } from "@/lib/format";
import { activeOf, enabledProfiles, hostKind } from "@/lib/hosts";
import { splitLines, useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { ProjectDependencyInventory } from "./ProjectDependencyInventory";
import { NpmMaintenanceCard } from "./NpmMaintenanceCard";
import { changeOver, formatChange, homeRelative, loadHistory, recordSample, saveHistory, type StorageSample } from "@/lib/storageHistory";
import { weeklyCleanupStatus } from "@/lib/weeklyCleanup";

const DAY = 24 * 3600 * 1000;
const TOP = 8;
const GIGABYTE = 1024 ** 3;

function cacheBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : formatBytes(bytes);
}

function shortDate(at: number): string {
  return new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
      <Meter label="Disk used" value={percent} color={low ? "#ffbd3a" : "#aae9ba"} track="#ffffff26" height={8} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold">
          <SwapText value={`${percent}% in use`} />
          {low && <span className="rounded-full bg-[#ffbd3a] px-2 py-0.5 text-[11px] text-[var(--forest)]">Running low</span>}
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
  if (entries.length === 0) return <p className="text-[13px] text-[var(--text-secondary)]">No folder sizes yet. Check space to measure them.</p>;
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

/* ---------- Candidate folders: choose, confirm, clean (Figma 03 / 22 / 14) ---------- */

const CACHE_KIND: Record<CleanupCacheId, string> = { npm: "npm", pip: "pip", nodeGyp: "node-gyp" };
const CLEAN_STATES = { busy: "skipped because it's in use right now", missing: "not found", skipped: "skipped by a safety check", failed: "couldn't be fully cleaned" } as const;
const OUTCOME_CHIP: Record<CacheCleanOutcome["state"], { label: string; tone: "ok" | "warn" | "neutral" }> = {
  cleaned: { label: "Cleaned", tone: "ok" },
  busy: { label: "In use", tone: "warn" },
  missing: { label: "Not found", tone: "neutral" },
  skipped: { label: "Skipped", tone: "warn" },
  failed: { label: "Failed", tone: "warn" },
};

function cleanSummary(result: Extract<CacheCleanResult, { status: "done" }>): string {
  const freed = result.results.reduce((total, r) => total + (r.state === "cleaned" ? r.freedBytes : 0), 0);
  const notes = result.results.filter((r) => r.state !== "cleaned").map((r) => `${CLEANUP_CACHES[r.id].label} ${CLEAN_STATES[r.state as keyof typeof CLEAN_STATES]}`);
  const free = typeof result.freeBytes === "number" ? ` WSL now has ${formatBytes(result.freeBytes)} free.` : "";
  return [`Freed ${formatBytes(freed)}.${free}`, ...notes.map((n) => n.charAt(0).toUpperCase() + n.slice(1) + ".")].join(" ");
}

function CacheRow({ cache, checked, onToggle, disabled, deleting, outcome }: {
  cache: CleanupCacheEstimate;
  checked: boolean;
  onToggle: (checked: boolean) => void;
  disabled: boolean;
  deleting: boolean;
  outcome: CacheCleanOutcome | undefined;
}) {
  const info = CLEANUP_CACHES[cache.id];
  const modifiedAt = cache.state === "measured" && typeof cache.modifiedAtMs === "number" && Number.isFinite(new Date(cache.modifiedAtMs).getTime()) ? new Date(cache.modifiedAtMs) : null;
  const choosable = cache.state === "measured" && cache.bytes > 0;
  const size = cache.state === "measured" ? cacheBytes(cache.bytes) : cache.state === "missing" ? "Not found" : "Not measured";
  const hint = (
    <>
      {info.label}
      {" · last modified "}
      {modifiedAt ? <time dateTime={modifiedAt.toISOString()}>{modifiedAt.toLocaleString()}</time> : "unknown"}
      {deleting && " · deleting…"}
      {outcome?.state === "cleaned" && ` · ${formatBytes(outcome.freedBytes)} freed`}
    </>
  );
  const label = <span className="font-semibold">{CACHE_KIND[cache.id]} <span className="font-normal text-[var(--text-secondary)]">·</span> <span className="font-mono text-[13px]">{info.path}</span></span>;
  return (
    <div className={cn(ROW_CLASS, "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5", !choosable && "opacity-70")}>
      {choosable ? (
        <Checkbox label={label} hint={hint} checked={checked} onCheckedChange={onToggle} disabled={disabled} />
      ) : (
        <div className="flex items-start gap-2.5 py-1.5">
          <Folder size={18} aria-hidden className="mt-px shrink-0 text-[var(--text-muted)]" />
          <div className="min-w-0">
            <div className="text-sm leading-snug">{label}</div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{info.label}</div>
          </div>
        </div>
      )}
      <span className="flex items-center gap-2">
        {deleting && <LoaderCircle size={14} aria-hidden className="animate-spin text-[var(--text-secondary)]" />}
        {outcome ? <Pill tone={OUTCOME_CHIP[outcome.state].tone}>{OUTCOME_CHIP[outcome.state].label}</Pill> : null}
        <span className="rounded-md bg-[var(--status-positive-fill)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--accent)]">{size}</span>
      </span>
    </div>
  );
}

function CandidateFolders({ host, user, profileId, selected: hostSelected, checkSpace }: {
  host: string; user: string; profileId: string; selected: boolean; checkSpace: () => Promise<unknown>;
}) {
  const toast = useToast();
  const target = { host: host.trim(), user: user.trim() };
  const available = VmTargetSchema.safeParse(target).success;
  const preview = useQuery({
    queryKey: ["cleanup-preview", target.host, target.user],
    queryFn: () => window.api.getCleanupPreview({ target }),
    enabled: false,
    retry: false,
  });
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
  const weekly = weeklyCleanupStatus(lastReview ? String(lastReview.at) : null, Date.now());

  const [selected, setSelected] = useState<Set<CleanupCacheId>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refreshChecks = async () => {
    await preview.refetch();
    await review.refetch();
  };

  const check = useAction(
    async () => {
      const fresh = await preview.refetch();
      await review.refetch();
      if (fresh.isError) throw new Error("Cache check unavailable. Check the SSH connection and try again.");
      return fresh.data;
    },
    {
      loadingMessage: "Measuring the cache folders in WSL…",
      resolve: (data) => data?.status === "unavailable" ? { state: "error", message: data.reason } : "Caches checked.",
    },
  );

  const caches = result?.status === "ready" ? result.caches : [];
  const chosen = caches.filter((cache): cache is Extract<CleanupCacheEstimate, { state: "measured" }> => cache.state === "measured" && selected.has(cache.id));
  const total = chosen.reduce((sum, cache) => sum + cache.bytes, 0);

  const clean = useAction(
    async () => {
      const ids = chosen.map((cache) => cache.id);
      const outcome = await window.api.cleanWslCaches({ target, ids });
      // Finished after the user left Cleanup: say so in a toast.
      if (!mounted.current) {
        if (outcome.status === "unavailable") toast.error("Cache cleanup didn't run", { description: outcome.reason });
        else toast.success("Cache cleanup finished", { description: cleanSummary(outcome) });
      }
      return outcome;
    },
    {
      loadingMessage: `Deleting ${chosen.map((cache) => CLEANUP_CACHES[cache.id].path).join(", ")}…`,
      resultSuccessMs: null,
      resolve: (outcome) => {
        if (outcome.status === "unavailable") return { state: "error", message: outcome.reason };
        const message = cleanSummary(outcome);
        return outcome.results.every((r) => r.state === "cleaned") ? message : { state: "warning", message };
      },
      reject: () => ({ state: "error", message: "Cleanup couldn't run. Nothing was confirmed as deleted." }),
      onSettled: () => {
        setConfirming(false);
        setSelected(new Set());
        void refreshChecks().then(() => checkSpace()).catch(() => undefined);
      },
    },
  );
  const outcomes = new Map<CleanupCacheId, CacheCleanOutcome>(clean.value?.status === "done" ? clean.value.results.map((r) => [r.id, r]) : []);
  const deleting = clean.busy;

  const toggle = (id: CleanupCacheId, checked: boolean) => {
    clean.reset();
    setConfirming(false);
    setSelected((now) => {
      const next = new Set(now);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const loading = review.isLoading && !result && !preview.isFetching;
  const first = useFirstLoad(result?.status === "ready");

  return (
    <Section
      level={3}
      title="Candidate folders"
      description="Known download caches in WSL. Nothing is deleted unless you choose caches and confirm."
      action={
        <>
          <Pill>Review only</Pill>
          <Button variant="outline" size="sm" state={check.buttonState} loadingLabel="Checking…" successLabel="Checked" icon={<FolderSearch size={13} aria-hidden />} disabled={!available || deleting} onClick={() => void check.run()}>
            Check caches
          </Button>
        </>
      }
    >
      <ResultLine className="empty:hidden" state={check.state} message={check.message} />
      {loading || (check.busy && !result) ? (
        <SkeletonGroup label="Checking caches">
          {[0, 1, 2].map((i) => <SkeletonRow key={i} control="none" />)}
        </SkeletonGroup>
      ) : !result ? (
        <div className={cn(ROW_CLASS, "flex items-center justify-between gap-3 px-4 py-3")}>
          <p className="text-[13px] text-[var(--text-secondary)]">{preview.isError ? "Cache check unavailable." : "No cache check yet."}</p>
          <Button variant="primary" size="sm" disabled={!available} onClick={() => void check.run()}>Check caches</Button>
        </div>
      ) : result.status === "unavailable" ? (
        <ResultLine variant="filled" state="error" message={result.reason} />
      ) : (
        <>
          {caches.every((cache) => cache.state === "missing") && <p className="text-[13px] text-[var(--text-secondary)]">None of the listed cache folders were found.</p>}
          <ul className="flex flex-col gap-2">
            {caches.map((cache, index) => (
              <StaggerItem key={cache.id} index={index} first={first}>
                <CacheRow
                  cache={cache}
                  checked={selected.has(cache.id)}
                  onToggle={(checked) => toggle(cache.id, checked)}
                  disabled={deleting}
                  deleting={deleting && selected.has(cache.id)}
                  outcome={outcomes.get(cache.id)}
                />
              </StaggerItem>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Approximate WSL cache usage, checked {shortDate(checkedAt)}{typeof result.freeBytes === "number" ? ` with ${formatBytes(result.freeBytes)} free` : ""}. Folder dates describe the directory itself, not whether files inside it are in use.
          </p>

          <Collapse open={confirming || deleting}>
            <section aria-label="Confirm cache cleanup" className="flex flex-col gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] p-4">
              <p className="text-[15px] font-semibold">Delete {formatBytes(total)} of download caches in WSL?</p>
              <ul className="flex flex-col gap-1 rounded-[10px] bg-[var(--inset)] px-3 py-2 text-xs">
                {chosen.map((cache) => (
                  <li key={cache.id} className="flex justify-between gap-3">
                    <span><span className="font-semibold">{CACHE_KIND[cache.id]}</span> · <code>{CLEANUP_CACHES[cache.id].path}</code></span>
                    <span className="tabular-nums">{cacheBytes(cache.bytes)}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">Only the contents of the chosen folders are deleted; the folders stay. npm, pip and node-gyp download them again when needed, so the next install may take longer. A cache in use right now is skipped.</p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" disabled={deleting} onClick={() => setConfirming(false)}>Cancel</Button>
                <Button variant="danger" size="sm" state={clean.buttonState} loadingLabel="Deleting…" successLabel="Deleted" onClick={() => void clean.run()}>
                  {`Delete ${formatBytes(total)}`}
                </Button>
              </div>
            </section>
          </Collapse>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-secondary)]">
              {chosen.length === 0 ? "Choose the caches to clean." : `${chosen.length} of ${caches.filter((c) => c.state === "measured" && c.bytes > 0).length} caches chosen · ${formatBytes(total)}`}
            </span>
            {!confirming && !deleting && (
              <Button variant="primary" size="sm" disabled={chosen.length === 0} onClick={() => { clean.reset(); setConfirming(true); }}>
                {chosen.length === 0 ? "Choose caches to clean" : `Review cleanup of ${formatBytes(total)}`}
              </Button>
            )}
          </div>
          <ResultLine className="empty:hidden" variant="filled" state={clean.state} message={clean.message} />
        </>
      )}

      <div className="flex items-start gap-3 rounded-[14px] bg-[var(--inset)] px-4 py-3">
        <History size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--accent)]" />
        <div className="min-w-0 flex-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">Review history</span>
            <span className={weekly.due ? "font-semibold text-[var(--status-warning-text)]" : "font-semibold text-[var(--accent)]"}>
              {weekly.due ? "Weekly check due" : "Weekly check up to date"}
            </span>
          </div>
          <p>
            {weekly.lastCheck === null
              ? "No completed check recorded."
              : `Last complete check ${shortDate(weekly.lastCheck)} · ${lastReview?.caches.filter((c) => c.state === "measured").length ?? 0} caches measured.`}{" "}
            Weekly checks run for the active Windows host while Elsewhere is running and disk notifications are on. Sizes are estimates; Elsewhere never deletes a folder on its own.
          </p>
        </div>
      </div>

      <NpmMaintenanceCard
        key={JSON.stringify([profileId, target.host, target.user, hostSelected])}
        input={{ target, profileId }}
        available={available && hostSelected}
        refresh={refreshChecks}
      />
    </Section>
  );
}

/* ---------- One host: hero, candidates, folders ---------- */

function useCheckSpace(query: UseQueryResult<VmStorage>, name: string) {
  return useAction(
    async () => {
      const fresh = await query.refetch();
      if (fresh.isError) throw new Error("The folder scan stopped before it finished.");
      return fresh.data;
    },
    {
      loadingMessage: `Measuring ${name}…`,
      resolve: (data) =>
        !data ? undefined
          : !data.reachable ? { state: "error", message: data.error ?? "The host did not answer." }
          : `Checked. ${formatBytes(data.diskTotalBytes - data.diskUsedBytes)} free.`,
    },
  );
}

function HostSection({ id, title, name, query, pc, extra }: {
  id: string;
  title: string;
  name: string;
  query: UseQueryResult<VmStorage>;
  pc: boolean;
  extra?: (checkSpace: () => Promise<unknown>) => ReactNode;
}) {
  const check = useCheckSpace(query, name);
  return (
    <div className="flex flex-col gap-5">
      <Section
        title={title}
        description={pc ? "Check the folders before you decide what to keep." : "The largest folders, measured on demand."}
        action={
          <Button variant="primary" size="sm" state={check.buttonState !== "idle" ? check.buttonState : query.isFetching ? "loading" : "idle"} loadingLabel="Checking…" successLabel="Checked"
            icon={<RefreshCw size={13} aria-hidden />} disabled={(query.isFetching && !check.busy) || notStarted(query)} onClick={() => void check.run()}>
            Check space
          </Button>
        }
      >
        <ResultLine className="empty:hidden" state={check.state} message={check.message} />
        <FreeSpaceHero id={id} query={query} pc={pc} />
      </Section>
      {extra?.(() => check.run())}
      <Section level={3} title="Largest folders" description={`Top ${TOP} on ${name}. Nothing here is deleted.`}>
        <LargestFolders query={query} />
      </Section>
    </div>
  );
}

function RemoteHost({ id, name, host, user, pc, selected, repos, many }: {
  id: string; name: string; host: string; user: string; pc: boolean; selected: boolean; repos: string; many: boolean;
}) {
  const query = useHostStorage(host, user);
  const target = { host: host.trim(), user: user.trim() };
  return (
    <HostSection
      id={id}
      name={name}
      title={pc ? (many ? `Space in WSL · ${name}` : "Space in WSL") : `Space on ${name}`}
      query={query}
      pc={pc}
      extra={pc ? (checkSpace) => (
        <>
          <CandidateFolders host={host} user={user} profileId={id} selected={selected} checkSpace={checkSpace} />
          <ProjectDependencyInventory
            target={target}
            profileId={id}
            configured={[...new Set(splitLines(repos).map((root) => root.replace(/\/+$/, "")).filter(Boolean))]}
            available={selected && VmTargetSchema.safeParse(target).success}
          />
        </>
      ) : undefined}
    />
  );
}

function MacHost() {
  const query = useMacStorage();
  return <HostSection id="mac" name="this Mac" title="This Mac" query={query} pc={false} />;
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
    <Section title="Space in WSL" description="Review npm, pip and node-gyp caches once Elsewhere can reach your PC over SSH.">
      <SettingsRow icon={<PlugZap />} title="Add your PC" description="Elsewhere needs the PC's address and SSH user." control={<Button size="sm" variant="primary" onClick={() => go("settings")}>Add a PC</Button>} />
    </Section>
  );
}

export function StorageView() {
  const [settings] = useSettings();
  const hosts = enabledProfiles(settings).filter((profile) => profile.host.trim() !== "");
  const hasPc = hosts.some((profile) => hostKind(profile) === "pc");
  const active = activeOf(settings).id;
  // The selected host first, so the screen opens on the PC the top bar shows.
  const ordered = [...hosts].sort((a, b) => Number(b.id === active) - Number(a.id === active));
  return (
    <div className="page-scroll flex flex-col gap-8">
      <div>
        <h1 className="page-title">Cleanup</h1>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">See what takes space in WSL and on this Mac. Nothing is deleted automatically.</p>
      </div>
      {!hasPc && <AddPcRow />}
      {ordered.map((profile) => (
        <RemoteHost key={profile.id} id={profile.id} name={profile.name} host={profile.host} user={profile.user} pc={hostKind(profile) === "pc"} selected={active === profile.id} repos={profile.vmRepos} many={hosts.length > 1} />
      ))}
      {window.api.platform === "win32" ? <LocalAppCacheCard /> : <MacHost />}
    </div>
  );
}
