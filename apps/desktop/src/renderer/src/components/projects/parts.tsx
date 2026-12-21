import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GitBranch } from "lucide-react";
import type { DevPreviewCandidate } from "@vmc/shared";
import { projectIdentity } from "@/lib/preview";
import { EASE_OUT } from "@/lib/ease";
import { Button } from "../motion/button/base";
import type { ProjectsModel, ProjectsPhase } from "./model";

export interface BodyProps {
  model: ProjectsModel;
  compact: boolean;
}

/** Crossfades between panel states. Keyed by state, so a background refresh never re-animates content. */
export function StateSwap({ phase, children }: { phase: ProjectsPhase; children: ReactNode }) {
  const key = phase.kind === "blocked" ? "blocked-" + phase.reason : phase.kind;
  return <div className="state-swap">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={key} className="state-layer"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}>
        {children}
      </motion.div>
    </AnimatePresence>
  </div>;
}

export function ProjectRow({ project, model, compact }: { project: DevPreviewCandidate; model: ProjectsModel; compact: boolean }) {
  const identity = projectIdentity(project);
  return <>
    <span className={"monogram mark-" + identity.color} aria-hidden>{identity.initials}</span>
    <div className="min-w-0">
      <strong className="truncate block" title={project.cwd}>{identity.name}</strong>
      <span className="ref"><GitBranch size={13} /><span className="truncate" title={identity.ref}>{identity.ref}</span></span>
      {!compact && <small className="truncate block" title={project.cwd}>{project.cwd}</small>}
    </div>
    <code>:{project.port}</code>
    <Button variant="outline" size="sm" aria-label={"Open preview for " + identity.name + " on port " + project.port}
      disabled={model.opening !== null} onClick={() => model.open(project)}>{model.opening === project.port ? "Opening…" : "Open preview"}</Button>
  </>;
}

/** Rows stagger in the first time they appear; rows already on screen stay put across refreshes. */
export function ProjectList({ projects, model, compact }: { projects: DevPreviewCandidate[]; model: ProjectsModel; compact: boolean }) {
  const seen = useRef(new Set<number>());
  // Record after commit, so a double render in development does not mark rows as seen early.
  useEffect(() => { for (const project of projects) seen.current.add(project.port); }, [projects]);
  let fresh = 0;
  return <ul className="project-list">
    <AnimatePresence initial={false}>
      {projects.map((project) => {
        const isNew = !seen.current.has(project.port);
        const delay = isNew ? Math.min(fresh++, 6) * 0.045 : 0;
        return <motion.li key={project.port} layout="position"
          initial={isNew ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT, delay }}>
          <ProjectRow project={project} model={model} compact={compact} />
        </motion.li>;
      })}
    </AnimatePresence>
  </ul>;
}

/** A row-shaped placeholder; the shimmer stops under reduced motion. */
export function SkeletonRows({ count, compact }: { count: number; compact: boolean }) {
  return <ul className="project-list" aria-hidden>
    {Array.from({ length: count }, (_, i) => <li key={i} className="skeleton-row" style={{ opacity: 1 - i * 0.14 }}>
      <span className="sk sk-mono" />
      <div className="grid gap-2">
        <span className="sk" style={{ width: `${46 - (i % 3) * 8}%`, height: 13 }} />
        <span className="sk" style={{ width: `${30 + (i % 2) * 10}%`, height: 10 }} />
        {!compact && <span className="sk" style={{ width: "62%", height: 9 }} />}
      </div>
      <span className="sk" style={{ width: 44, height: 12 }} />
      <span className="sk" style={{ width: 108, height: 34, borderRadius: 10 }} />
    </li>)}
  </ul>;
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
      "not-pc": { tone: "setup", title: "Pick a Windows PC", body: "Dev Preview looks for Electron renderers in WSL. Switch to a PC in the top bar, or change this host's type in Settings.", action: settings("Connection settings") },
      approval: { tone: "setup", title: "Approve SSH first", body: "Review " + hostName + " in Settings → Connection, then approve it in the browser.", action: settings("Review and approve") },
      offline: { tone: "rest", title: hostName + " isn't answering", body: "It may be asleep or off Tailscale. Wake it from Home → Power, or check the connection.", action: settings("Check connection") },
    }[phase.reason] as StateCopy;
    case "checking": return { tone: "wait", title: "Checking SSH", body: "Reaching " + hostName + " over Tailscale." };
    case "scanning": return { tone: "wait", title: "Scanning WSL", body: "Looking for Electron Vite renderers on loopback ports." };
    case "failed": return { tone: "error", title: "Scan failed", body: phase.message, action: { label: "Try again", run: model.rescan } };
    case "empty": return { tone: "rest", title: "Nothing running in WSL", body: "Start a project's Electron Vite dev server in a Git checkout, then scan again.", action: { label: "Scan again", run: model.rescan } };
    case "ready": return null;
  }
}
