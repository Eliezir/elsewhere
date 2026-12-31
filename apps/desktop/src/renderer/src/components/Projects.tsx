import { ChevronRight } from "lucide-react";
import { useNavigate } from "@/lib/nav-context";
import { Button } from "@/components/controls";
import { ResultLine } from "@/components/ui";
import { useProjectsModel } from "./projects/model";
import { ProjectList, ProjectsState, ScanButton, StateSwap, statusText, useScanAction, visibleProjects } from "./projects/parts";
import "./projects/projects.css";

/**
 * Home's "Running projects": the first three renderers as rows (icon, name, branch, port,
 * Open preview), with Scan WSL and a link to the full Dev Preview list.
 * The full page lives in DevPreviewView.
 */
export function Projects() {
  const go = useNavigate();
  const model = useProjectsModel(() => go("settings"));
  const scan = useScanAction(model);
  const { phase } = model;
  const projects = phase.kind === "ready" ? phase.projects : [];

  return (
    <section data-tour="projects" className="flex min-w-0 flex-col gap-3" aria-labelledby="running-projects-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="running-projects-title" className="home-heading">Running projects</h2>
        <div className="flex items-center gap-2">
          {projects.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => go("devPreview")}>
              {projects.length > 3 ? `View all ${projects.length}` : "View all"}
              <ChevronRight size={13} aria-hidden />
            </Button>
          )}
          <ScanButton model={model} scan={scan} variant="outline" />
        </div>
      </div>
      <p className="sr-only" role="status">{statusText(model)}</p>
      <StateSwap phase={phase} fill>
        {phase.kind === "ready"
          ? <ProjectList projects={visibleProjects(phase.projects, true)} model={model} variant="home" />
          : <ProjectsState model={model} rows={3} variant="home" scan={scan} />}
      </StateSwap>
      {/* Only errors from a manual scan; success is already visible in the list. */}
      <ResultLine className="empty:hidden" state={scan.state === "error" ? "error" : "idle"} message={scan.message} />
    </section>
  );
}
