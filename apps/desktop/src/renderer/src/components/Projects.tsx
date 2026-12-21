import { useContext } from "react";
import { RefreshCw } from "lucide-react";
import { useNavigate } from "@/lib/nav-context";
import { Button } from "./motion/button/base";
import { useProjectsModel } from "./projects/model";
import { StateSwap, statusText } from "./projects/parts";
import { PROJECT_VARIANTS, ProjectsVariant } from "./projects/variants";
import "./projects/projects.css";

export function Projects({ compact = false }: { compact?: boolean }) {
  const go = useNavigate();
  const model = useProjectsModel(() => go("settings"));
  const variant = useContext(ProjectsVariant);
  const { Body } = PROJECT_VARIANTS.find((v) => v.id === variant) ?? PROJECT_VARIANTS[0];
  const { phase } = model;
  const projects = phase.kind === "ready" ? phase.projects : [];

  return <section className={"projects" + (compact ? " projects-compact" : "")} aria-label="Running projects">
    <div className="panel-head">
      <h2>{compact ? "Running projects" : "Dev Preview"}</h2>
      <Button size="sm" variant="secondary" onClick={model.rescan} disabled={!model.canScan}>
        <RefreshCw size={14} className={model.scanning ? "animate-spin" : ""} />{model.scanning ? "Scanning…" : "Scan WSL"}
      </Button>
    </div>
    {!compact && <p>Open a renderer in its own Mac window. Hot reload stays with that project. Main and preload scripts stay off the Mac.</p>}
    <p className="sr-only" role="status">{statusText(model)}</p>
    <StateSwap phase={phase}><Body model={model} compact={compact} /></StateSwap>
    <div className="project-foot">
      <small role="status">{model.footnote}</small>
      {compact && projects.length > 3 && <button onClick={() => go("devPreview")}>View all {projects.length} projects</button>}
    </div>
  </section>;
}
