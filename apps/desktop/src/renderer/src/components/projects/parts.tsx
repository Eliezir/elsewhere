import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ExternalLink, GitBranch, MonitorDot, Moon, PlugZap, Radar, RefreshCw, ServerOff } from "lucide-react";
import type { DevPreviewCandidate } from "@vmc/shared";
import { projectIdentity } from "@/lib/preview";
import { useMotionPreset } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/controls";
import { ResultLine, SkeletonBar, SkeletonGroup, useAction } from "@/components/ui";
import type { ProjectsModel, ProjectsPhase } from "./model";
import { ROW_CLASS, StaggerItem, useFirstLoad } from "./motion";

/** Crossfades between panel states. Keyed by state, so a background refresh never re-animates content. */
export function StateSwap({ phase, fill = false, children }: { phase: ProjectsPhase; /** Take all the height the parent offers. */ fill?: boolean; children: ReactNode }) {
  const preset = useMotionPreset();
  const key = phase.kind === "blocked" ? "blocked-" + phase.reason : phase.kind === "checking" || phase.kind === "scanning" ? "wait" : phase.kind;
  return (
    <div className={cn("relative", fill && "flex flex-1 flex-col")}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={key} {...preset.fadeRise} className={cn(fill && "flex flex-1 flex-col")}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Home: icon · name/branch · port · button. Dev Preview table: the same, aligned under a header. */
export const TABLE_COLUMNS = "grid-cols-[minmax(0,1fr)_76px_140px]";

export function Monogram({ project }: { project: DevPreviewCandidate }) {
  const identity = projectIdentity(project);
  return (
    <span className={"monogram monogram-sm mark-" + identity.color} aria-hidden>
      {identity.initials}
    </span>
  );
}

export function ProjectRow({ project, model, variant }: { project: DevPreviewCandidate; model: ProjectsModel; variant: "home" | "table" }) {
  const identity = projectIdentity(project);
  const open = useAction(() => model.openPreview(project), {
    loadingMessage: `Opening ${identity.name} in its own window…`,
    resolve: (result) =>
      result.status === "opened" ? `Preview window opened for port ${project.port}.` : { state: "error", message: result.message },
  });
  const table = variant === "table";
  return (
    <div className={cn(ROW_CLASS, "grid items-center gap-x-3 gap-y-2 px-3.5 py-3", table ? TABLE_COLUMNS : "grid-cols-[minmax(0,1fr)_auto_auto]")}>
      <div className="flex min-w-0 items-center gap-3">
        <Monogram project={project} />
        <div className="min-w-0">
          <strong className="block truncate text-sm font-semibold" title={project.cwd}>
            {identity.name}
          </strong>
          <span className="flex min-w-0 items-center gap-1.5 font-mono text-xs text-[var(--text-secondary)]">
            <GitBranch size={12} aria-hidden className="shrink-0" />
            <span className="truncate" title={identity.ref}>
              {identity.ref}
            </span>
          </span>
          {table && (
            <span className="block truncate text-[11px] text-[var(--text-muted)]" title={project.cwd}>
              {project.cwd}
            </span>
          )}
        </div>
      </div>
      <code className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">:{project.port}</code>
      <Button
        variant="outline"
        size="sm"
        className={table ? "justify-self-end" : undefined}
        state={open.buttonState}
        loadingLabel="Opening…"
        successLabel="Opened"
        icon={<ExternalLink size={13} aria-hidden />}
        aria-label={"Open preview for " + identity.name + " on port " + project.port}
        onClick={() => void open.run()}
      >
        Open preview
      </Button>
      <ResultLine className="col-span-full empty:hidden" state={open.state} message={open.message} />
    </div>
  );
}

/** Rows stagger in on first load only; rows that arrive with a later refresh just fade in. */
export function ProjectList({ projects, model, variant }: { projects: DevPreviewCandidate[]; model: ProjectsModel; variant: "home" | "table" }) {
  const first = useFirstLoad();
  return (
    <ul className="flex flex-col gap-2">
      {projects.map((project, index) => (
        <StaggerItem key={project.port} index={index} first={first}>
          <ProjectRow project={project} model={model} variant={variant} />
        </StaggerItem>
      ))}
    </ul>
  );
}

/** "Scan WSL": loading while the scan runs, then the count or the real error under it. */
export function useScanAction(model: ProjectsModel) {
  return useAction(() => model.rescan(), {
    loadingMessage: "Looking for Electron renderers in WSL…",
    resolve: (count) => (count === 0 ? "Scan finished. Nothing running in WSL." : `Scan finished. ${count} ${count === 1 ? "renderer" : "renderers"} running.`),
  });
}

export function ScanButton({ model, scan, variant = "primary" }: { model: ProjectsModel; scan: ReturnType<typeof useScanAction>; variant?: "primary" | "outline" }) {
  // A scheduled refetch also counts as scanning, so the button never offers a second scan on top of one.
  const busy = scan.buttonState === "loading" || (model.scanning && scan.buttonState === "idle");
  return (
    <Button
      variant={variant}
      size="sm"
      state={busy ? "loading" : scan.buttonState}
      loadingLabel="Scanning…"
      successLabel="Scanned"
      icon={<RefreshCw size={13} aria-hidden />}
      disabled={!model.canScan}
      onClick={() => void scan.run()}
    >
      Scan WSL
    </Button>
  );
}

export function visibleProjects(projects: DevPreviewCandidate[], compact: boolean) {
  return compact ? projects.slice(0, 3) : projects;
}

/** The one sentence screen readers hear for each state. */
export function statusText(model: ProjectsModel): string {
  const { phase } = model;
  switch (phase.kind) {
    case "blocked": return {
      "no-host": "No PC added yet.",
      "not-pc": "The selected host is not a Windows PC.",
      approval: "SSH needs your approval.",
      offline: model.hostName + " is not responding.",
      asleep: model.hostName + " is asleep.",
    }[phase.reason];
    case "checking": return "Checking the SSH connection to " + model.hostName + ".";
    case "scanning": return "Looking for Electron renderers in WSL.";
    case "failed": return "Scan failed. " + phase.message;
    case "empty": return "No renderers running in WSL.";
    case "ready": return phase.projects.length + (phase.projects.length === 1 ? " project running." : " projects running.");
  }
}

export interface StateCopy {
  title: string;
  body: string;
  /** The one action that moves the user forward from this state. */
  action?: { label: string; run(): void };
  tone: "setup" | "wait" | "rest" | "error";
}

export function stateCopy(model: ProjectsModel): StateCopy | null {
  const { phase, hostName } = model;
  const settings = (label: string) => ({ label, run: model.openSettings });
  switch (phase.kind) {
    case "blocked": return {
      "no-host": { tone: "setup", title: "Add your PC", body: "Elsewhere finds running projects over SSH once it knows your PC's address and user.", action: settings("Add a PC") },
      "not-pc": { tone: "setup", title: "Pick a Windows PC", body: "Dev Preview looks for Electron renderers in WSL. Switch computers or change this host's type in Settings.", action: settings("Connection settings") },
      approval: { tone: "setup", title: "Approve SSH first", body: "Review " + hostName + " in Settings → Connection, then approve it in the browser.", action: settings("Review and approve") },
      offline: { tone: "rest", title: hostName + " isn't answering", body: "It may be asleep or off Tailscale. Wake it from Home → Power, or check the connection.", action: settings("Check connection") },
      asleep: { tone: "rest", title: hostName + " is asleep", body: "Wake it from Home → Power or with your Alexa routine. Projects show up again once it answers." },
    }[phase.reason] as StateCopy;
    case "checking": return { tone: "wait", title: "Checking SSH", body: "Reaching " + hostName + " over Tailscale." };
    case "scanning": return { tone: "wait", title: "Scanning WSL", body: "Looking for Electron Vite renderers on loopback ports." };
    case "failed": return { tone: "error", title: "Scan failed", body: phase.message };
    case "empty": return { tone: "rest", title: "Nothing running in WSL", body: "Start a project's Electron Vite dev server in a Git checkout, then scan WSL." };
    case "ready": return null;
  }
}

/** A placeholder in the shape of a project row (monogram, name/branch, port, button). */
function ProjectSkeleton({ variant }: { variant: "home" | "table" }) {
  return (
    <div aria-hidden className={cn("grid items-center gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-3.5 py-3", variant === "table" ? TABLE_COLUMNS : "grid-cols-[minmax(0,1fr)_auto_auto]")}>
      <div className="flex items-center gap-3">
        <SkeletonBar width={36} height={36} radius={10} />
        <div className="flex flex-1 flex-col gap-2">
          <SkeletonBar width="40%" height={11} />
          <SkeletonBar width="28%" height={9} />
        </div>
      </div>
      <SkeletonBar width={40} height={10} />
      <SkeletonBar width={112} height={28} radius={999} className={variant === "table" ? "justify-self-end" : undefined} />
    </div>
  );
}

/**
 * Every state except a list. Waiting: skeleton rows. Blocked or empty: one line and the action that
 * moves forward; a row in the table, an outlined area that fills the space on Home. Empty has no
 * action of its own, Scan WSL is right above it. Failed: the real message as an error line, with Try again.
 */
export function ProjectsState({ model, rows, variant, scan }: { model: ProjectsModel; rows: number; variant: "home" | "table"; scan: ReturnType<typeof useScanAction> }) {
  const { phase } = model;
  const copy = stateCopy(model);
  if (!copy) return null;
  if (copy.tone === "wait") {
    return (
      <SkeletonGroup label={copy.title}>
        {Array.from({ length: rows }, (_, i) => <ProjectSkeleton key={i} variant={variant} />)}
      </SkeletonGroup>
    );
  }
  const Icon = copy.tone === "error" ? AlertTriangle
    : phase.kind === "blocked" ? (phase.reason === "asleep" ? Moon : phase.reason === "offline" ? ServerOff : phase.reason === "not-pc" ? MonitorDot : PlugZap)
    : Radar;
  const home = variant === "home";
  return (
    <div
      className={home
        ? "flex min-h-[180px] flex-1 flex-col items-center justify-center gap-3 rounded-[18px] border-[1.5px] border-dashed border-[var(--state-row-border-hover)] px-6 py-6 text-center"
        : cn(ROW_CLASS, "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5")}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-9 place-items-center rounded-[10px]",
          copy.tone === "error" ? "bg-[var(--status-error-fill)] text-[var(--status-error-text)]"
            : copy.tone === "rest" ? "bg-[var(--status-warning-fill)] text-[var(--status-warning-text)]"
            : "bg-[var(--status-positive-fill)] text-[var(--accent)]",
        )}
      >
        <Icon size={17} />
      </span>
      <div className={cn("min-w-0", home && "max-w-[340px]")}>
        <div className="text-sm font-semibold">{copy.title}</div>
        {copy.tone === "error" ? (
          <ResultLine state="error" message={copy.body} />
        ) : (
          <p className="text-xs leading-snug text-[var(--text-secondary)]">{copy.body}</p>
        )}
      </div>
      {phase.kind === "failed" ? (
        <Button variant="outline" size="sm" state={scan.buttonState} loadingLabel="Scanning…" successLabel="Scanned" disabled={!model.canScan} onClick={() => void scan.run()}>
          Try again
        </Button>
      ) : copy.action ? (
        <Button variant="primary" size="sm" onClick={copy.action.run}>
          {copy.action.label}
        </Button>
      ) : null}
    </div>
  );
}
