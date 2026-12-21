import { PanelsTopLeft } from "lucide-react";
import { Button } from "../../motion/button/base";
import { ProjectList, visibleProjects, type BodyProps } from "../parts";

const LINES = {
  "no-host": "Add your PC to find running projects.",
  "not-pc": "Select a Windows PC with WSL to find Electron projects.",
  approval: "Connect to your PC to see running projects.",
  offline: "Connect to your PC to see running projects.",
} as const;

/** Today's design: one dashed box and one sentence for every state. Kept for comparison. */
export function CurrentBody({ model, compact }: BodyProps) {
  const { phase } = model;
  if (phase.kind === "ready") return <ProjectList projects={visibleProjects(phase.projects, compact)} model={model} compact={compact} />;
  const line = phase.kind === "blocked" ? LINES[phase.reason]
    : phase.kind === "checking" ? "Checking the SSH connection…"
    : phase.kind === "scanning" ? "Looking for Electron renderers in WSL…"
    : phase.kind === "failed" ? phase.message
    : "No renderers found. Start Electron Vite or an opted-in headless renderer in WSL.";
  return <div className="project-empty">
    <PanelsTopLeft size={26} aria-hidden />
    <p>{line}</p>
    {phase.kind === "blocked" && <Button size="sm" onClick={model.openSettings}>Connection settings</Button>}
  </div>;
}
