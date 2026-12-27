import type { SpaceProject, SpaceReady, SpaceTarget } from "@vmc/shared";
import { Boxes, FolderSearch, FolderX, Package } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ClaudeMark } from "@/components/ClaudeMark";
import { Button, Segmented } from "@/components/controls";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { ROW_CLASS } from "@/components/projects/motion";
import { ResultLine, Section, SettingsRow, SkeletonGroup, SkeletonRow } from "@/components/ui";
import { formatBytes } from "@/lib/format";
import { chosenFrom, clearable, clearableBytes, dependenciesFor, lastUsed, projectsFor, removable, suggestions } from "@/lib/space";
import { cn } from "@/lib/utils";
import { CleanupRoutines } from "./CleanupRoutines";
import { Note, ProjectName, Row, Size } from "./parts";
import { ReviewBar } from "./ReviewBar";
import { useSpace, type Space } from "./useSpace";

const SECTIONS = ["Overview", "Projects", "Dependencies", "Caches", "Folders", "Routines"] as const;
type SectionId = (typeof SECTIONS)[number];
/** Kept while the app is open, so switching computers stays in the same section. */
let lastSection: SectionId = "Overview";

const IDLE = [
  { value: "0", label: "Any time" },
  { value: "30", label: "1 month" },
  { value: "90", label: "3 months" },
] as const;
type Idle = (typeof IDLE)[number]["value"];
const OLD_DAYS = 30;

const total = <T,>(rows: readonly T[], bytes: (row: T) => number) => rows.reduce((sum, row) => sum + bytes(row), 0);
const projectHint = (p: SpaceProject, more: string) => <><span className="break-all">{p.path}</span>{` · ${lastUsed(p.lastUsedAt)}`}{more && ` · ${more}`}</>;

function Empty({ children }: { children: ReactNode }) {
  return <p className={cn(ROW_CLASS, "px-4 py-3 text-[13px] text-[var(--text-secondary)]")}>{children}</p>;
}

function List({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-2">{children}</ul>;
}

/** Above each list: what ticking does, the filter, and choosing all of it at once. */
function ListHeader({ hint, idle, onIdle, keys, space }: { hint: string; idle?: Idle; onIdle?: (idle: Idle) => void; keys: string[]; space: Space }) {
  const all = keys.length > 0 && keys.every((key) => space.choice.has(key));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 flex-1 basis-64 text-[13px] text-[var(--text-secondary)]">{hint}</p>
      <div className="flex flex-wrap items-center gap-3">
        {idle !== undefined && onIdle && <span className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">Unused for<Segmented id="cleanup-idle" label="Unused for" options={IDLE} value={idle} onChange={onIdle} /></span>}
        {keys.length > 0 && <Button variant="outline" size="sm" disabled={space.cleaning} onClick={() => space.set(keys, !all)}>{all ? "Choose none" : `Choose all ${keys.length}`}</Button>}
      </div>
    </div>
  );
}

function Recent({ hidden, onShow }: { hidden: number; onShow: () => void }) {
  if (hidden === 0) return null;
  return <Button className="self-start" variant="ghost" size="sm" onClick={onShow}>{`Show ${hidden} used more recently`}</Button>;
}

function Overview({ scan, space, go }: { scan: SpaceReady; space: Space; go: (section: SectionId) => void }) {
  const ideas = suggestions(scan, space.notes, OLD_DAYS);
  const rows = [
    { id: "projects", icon: <FolderX />, title: "Old projects", text: "Unused for a month, with all work safe in git. Deletes the whole project.", keys: ideas.projects, section: "Projects" },
    { id: "parts", icon: <Boxes />, title: "Dependencies of old projects", text: "Unused for a month. Your code stays.", keys: ideas.parts, section: "Dependencies" },
    { id: "caches", icon: <Package />, title: "Package caches", text: "Downloaded again when a tool needs them.", keys: ideas.caches, section: "Caches" },
  ] as const;
  const picks = ideas.claude;
  const chosen = (keys: readonly string[]) => keys.length > 0 && keys.every((key) => space.choice.has(key));
  const size = (keys: readonly string[]) => formatBytes(chosenFrom(scan, new Set(keys)).bytes);
  const choose = (keys: readonly string[], label: string) => (
    <Button variant={chosen(keys) ? "outline" : "primary"} size="sm" aria-label={`${chosen(keys) ? "Don't choose" : "Choose"} ${label}`} disabled={keys.length === 0 || space.cleaning} onClick={() => space.set(keys, !chosen(keys))}>
      {chosen(keys) ? "Chosen" : `Choose ${size(keys)}`}
    </Button>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-[14px] bg-[var(--inset)] px-4 py-3 text-[13px] leading-relaxed">
        <ClaudeMark size={16} className={cn(space.reviewing && "animate-pulse")} />
        <p className="min-w-0 flex-1" role="status">{space.reviewing ? "Claude is reviewing the list…" : space.reviewText ?? "Scan again to get Claude's advice."}</p>
        {!space.reviewing && picks.length > 0 && choose(picks, "Claude's picks")}
      </div>
      {rows.map((row) => (
        <SettingsRow
          key={row.id}
          icon={row.icon}
          title={`${row.title}${row.keys.length > 0 ? ` · ${row.keys.length}` : ""}`}
          description={row.keys.length > 0 ? row.text : "Nothing to clear here."}
          control={<><Button variant="ghost" size="sm" aria-label={`See ${row.title.toLowerCase()}`} onClick={() => go(row.section)}>See list</Button>{choose(row.keys, row.title.toLowerCase())}</>}
        />
      ))}
    </div>
  );
}

function Projects({ scan, space, idle, setIdle }: { scan: SpaceReady; space: Space; idle: Idle; setIdle: (idle: Idle) => void }) {
  const shown = projectsFor(scan.projects, Number(idle));
  const ready = shown.filter(removable);
  const blocked = shown.filter((p) => !removable(p));
  return (
    <div className="flex flex-col gap-3">
      <ListHeader hint="Ticking one deletes the whole project. Only projects with all work safe in git can be ticked." idle={idle} onIdle={setIdle} keys={ready.map((p) => `project:${p.id}`)} space={space} />
      {ready.length === 0 && <Empty>No projects here can be deleted.</Empty>}
      <List>
        {ready.map((p) => (
          <Row key={p.id} label={<ProjectName project={p} />} hint={projectHint(p, p.extraCount > 0 ? `${p.extraCount} not in git` : "")} bytes={p.bytes} note={space.notes[`project:${p.id}`]}
            checked={space.choice.has(`project:${p.id}`)} onChange={(on) => space.set([`project:${p.id}`], on)} disabled={space.cleaning} />
        ))}
      </List>
      {blocked.length > 0 && (
        <>
          <div className="mt-2">
            <h4 className="text-sm font-semibold">Can't be deleted yet</h4>
            <p className="text-xs text-[var(--text-secondary)]">These hold work that exists only here, or something uses them. You can still clear their dependencies.</p>
          </div>
          <List>{blocked.map((p) => <Row key={p.id} label={<ProjectName project={p} />} hint={projectHint(p, p.blockers.join(" · "))} bytes={p.bytes} />)}</List>
        </>
      )}
      <Recent hidden={scan.projects.length - shown.length} onShow={() => setIdle("0")} />
    </div>
  );
}

function Dependencies({ scan, space, idle, setIdle }: { scan: SpaceReady; space: Space; idle: Idle; setIdle: (idle: Idle) => void }) {
  const shown = dependenciesFor(scan.projects, Number(idle));
  return (
    <div className="flex flex-col gap-3">
      <ListHeader hint="Ticking one clears its dependencies and build files. Your code stays." idle={idle} onIdle={setIdle} keys={shown.filter(clearable).map((p) => `parts:${p.id}`)} space={space} />
      {shown.length === 0 && <Empty>No dependencies or build files to clear here.</Empty>}
      <List>
        {shown.map((p) => {
          const names = [...new Set(p.parts.map((part) => part.path.split("/").at(-1)))].join(", ");
          const gone = space.choice.has(`project:${p.id}`);
          return (
            <Row key={p.id} label={<ProjectName project={p} />} hint={projectHint(p, gone ? "the whole project is chosen" : p.inUse ? `In use by ${p.inUse}` : names)} bytes={clearableBytes(p)}
              note={space.notes[`project:${p.id}`]} checked={gone || space.choice.has(`parts:${p.id}`)} onChange={(on) => space.set([`parts:${p.id}`], on)} disabled={space.cleaning || gone || !clearable(p)} />
          );
        })}
      </List>
      <Recent hidden={dependenciesFor(scan.projects, 0).length - shown.length} onShow={() => setIdle("0")} />
    </div>
  );
}

function Caches({ scan, space }: { scan: SpaceReady; space: Space }) {
  const caches = scan.caches.filter((c) => c.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  return (
    <div className="flex flex-col gap-3">
      <ListHeader hint="Downloaded again the next time a tool needs them." keys={suggestions(scan, {}, OLD_DAYS).caches} space={space} />
      {caches.length === 0 && <Empty>No package caches found.</Empty>}
      <List>
        {caches.map((c) => {
          const note = space.notes[`cache:${c.id}`];
          const facts = [c.blocked, !c.routine && c.id !== "playwright" ? "projects share files with it" : null].filter(Boolean).join(" · ");
          return (
            <Row key={c.id} label={<span className="font-semibold">{c.label}</span>} hint={<><span className="break-all font-mono">{c.path}</span>{facts && ` · ${facts}`}</>} bytes={c.bytes}
              // What a cache is doesn't need explaining; a reason to leave it does.
              note={note?.advice === "clear" ? undefined : note} checked={space.choice.has(`cache:${c.id}`)} onChange={(on) => space.set([`cache:${c.id}`], on)} disabled={space.cleaning || c.blocked !== null} />
          );
        })}
      </List>
    </div>
  );
}

function Folders({ scan, space, largest }: { scan: SpaceReady | null; space: Space; largest: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      {scan && scan.others.length > 0 && (
        <Section level={3} title="Not a project or a cache" description="Folders of 1 GB or more to look at yourself. Elsewhere doesn't delete these.">
          <ul className="divide-y divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4">
            {scan.others.map((other) => (
              <li key={other.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="break-all font-mono text-xs">{other.path}</div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{lastUsed(other.lastUsedAt).replace("used", "changed").replace("Used", "Changed")}</div>
                  <Note note={space.notes[`other:${other.path}`]} />
                </div>
                <Size bytes={other.bytes} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section level={3} title="Largest folders" description="Everything in them counts, including projects and caches.">{largest}</Section>
    </div>
  );
}

/** Cleanup for one computer: free space, then one section at a time. */
export function ComputerCleanup({ target, name, available, selected, hero, largest, refresh, extra }: {
  target: SpaceTarget; name: string; available: boolean; selected: boolean; hero: ReactNode; largest: ReactNode; refresh: () => Promise<unknown>; extra?: ReactNode;
}) {
  const space = useSpace(target, name, refresh);
  const [section, setSection] = useState<SectionId>(lastSection);
  const [idle, setIdle] = useState<Idle>("30");
  const scan = space.ready;
  const go = (next: SectionId) => {
    lastSection = next;
    setSection(next);
  };
  const sizes: Partial<Record<SectionId, number>> = scan ? {
    Projects: total(scan.projects, (p) => p.bytes ?? 0),
    Dependencies: total(scan.projects, clearableBytes),
    Caches: total(scan.caches, (c) => c.bytes),
    Folders: total(scan.others, (o) => o.bytes),
  } : {};

  const needsScan = section !== "Routines" && section !== "Folders";
  const content = !scan && needsScan ? (
    space.scanning ? <SkeletonGroup label="Scanning">{[0, 1, 2].map((i) => <SkeletonRow key={i} control="none" />)}</SkeletonGroup> : (
      <div className={cn(ROW_CLASS, "flex flex-wrap items-center justify-between gap-4 px-4 py-4")}>
        <p className="min-w-0 flex-1 basis-72 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {`Scan ${name} to see what you can clear. Claude Code there gets the names, sizes, dates and git status, never what is inside the files.`}
        </p>
        <Button variant="primary" size="sm" icon={<FolderSearch size={13} aria-hidden />} disabled={!available} onClick={() => void space.start()}>Scan with Claude</Button>
      </div>
    )
  ) : section === "Overview" ? scan && <Overview scan={scan} space={space} go={go} />
    : section === "Projects" ? scan && <Projects scan={scan} space={space} idle={idle} setIdle={setIdle} />
    : section === "Dependencies" ? scan && <Dependencies scan={scan} space={space} idle={idle} setIdle={setIdle} />
    : section === "Caches" ? scan && <Caches scan={scan} space={space} />
    : section === "Folders" ? <Folders scan={scan} space={space} largest={largest} />
    : <><CleanupRoutines target={target} name={name} available={available} selected={selected} />{extra}</>;

  return (
    <div className="flex flex-col gap-4">
      {hero}
      <Tabs value={section} onValueChange={go}>
        <div className="flex items-center justify-between gap-3">
          <TabsList aria-label="Cleanup sections" className="settings-tabs" wrapperClassName="min-w-0 flex-1">
            {SECTIONS.map((id) => (
              <TabsTrigger key={id} value={id}>
                {id}{sizes[id] ? <span className="ml-1.5 text-[11px] font-normal tabular-nums opacity-75">{formatBytes(sizes[id])}</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {(scan || space.scanning) && (
            <Button className="shrink-0" variant="outline" size="sm" state={space.scanning ? "loading" : "idle"} loadingLabel="Scanning…" icon={<FolderSearch size={13} aria-hidden />} disabled={!available || space.cleaning} onClick={() => void space.start()}>Scan again</Button>
          )}
        </div>
        <TabsContent value={section} className="mt-4 flex flex-col gap-3">
          {space.scanError && <ResultLine variant="filled" state="error" message={space.scanError} />}
          {scan && !scan.complete && <ResultLine state="warning" message="There were too many folders to check them all, so this list is incomplete." />}
          {content}
        </TabsContent>
      </Tabs>
      {scan && <ReviewBar space={space} scan={scan} name={name} />}
    </div>
  );
}
