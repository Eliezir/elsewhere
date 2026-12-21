import { useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/motion/input";
import { ResultLine } from "@/components/ui";
import { useNavigate } from "@/lib/nav-context";
import { projectIdentity } from "@/lib/preview";
import { cn } from "@/lib/utils";
import { useProjectsModel } from "@/components/projects/model";
import { ProjectList, ProjectsState, ScanButton, StateSwap, statusText, TABLE_COLUMNS, useScanAction } from "@/components/projects/parts";
import "@/components/projects/projects.css";

function Chip({ label, count, active }: { label: string; count: number; active?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold tabular-nums",
        active ? "border-transparent bg-[var(--status-positive-fill)] text-[var(--accent)]" : "border-[var(--hairline)] bg-[var(--glass-strong)] text-[var(--text-secondary)]",
      )}
    >
      {label} · {count}
    </span>
  );
}

/** Figma 02: header with Scan WSL, a filter with counts, a table of renderers and the isolation note. */
export function DevPreviewView() {
  const go = useNavigate();
  const model = useProjectsModel(() => go("settings"));
  const scan = useScanAction(model);
  const [filter, setFilter] = useState("");
  const { phase } = model;
  const projects = phase.kind === "ready" ? phase.projects : [];
  const needle = filter.trim().toLowerCase();
  const shown = needle === ""
    ? projects
    : projects.filter((project) => {
      const identity = projectIdentity(project);
      return `${identity.name} ${identity.ref} ${project.port} ${project.cwd}`.toLowerCase().includes(needle);
    });

  return (
    <div className="page-scroll flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="page-title">Dev Preview</h1>
          <h2 className="home-heading mt-4">Renderers in WSL</h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">Each project opens in its own Mac window.</p>
        </div>
        <div className="flex flex-col items-end gap-1.5 pt-11">
          <ScanButton model={model} scan={scan} />
          <ResultLine className="max-w-[320px] text-right empty:hidden" state={scan.state} message={scan.message} />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Filter by name, branch or port"
          placeholder="Filter by name, branch or port"
          value={filter}
          onChange={setFilter}
          disabled={projects.length === 0}
          leftIcon={<Search size={14} aria-hidden />}
          className="min-w-[220px] flex-1"
          classNames={{ field: "h-9 rounded-[10px] border-[var(--hairline)] bg-[var(--glass-strong)]", input: "text-[13px]" }}
        />
        <Chip label="All" count={projects.length} active={needle === ""} />
        {needle !== "" && <Chip label="Matching" count={shown.length} active />}
      </div>

      <section aria-label="Running renderers" className="flex flex-col gap-2">
        <div className={cn("grid gap-3 px-3.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]", TABLE_COLUMNS)} aria-hidden>
          <span>Project and branch</span>
          <span>Port</span>
          <span className="text-right">Mac window</span>
        </div>
        <p className="sr-only" role="status">{statusText(model)}</p>
        <StateSwap phase={phase}>
          {phase.kind === "ready" ? (
            shown.length > 0
              ? <ProjectList projects={shown} model={model} variant="table" />
              : <p className="rounded-[14px] border border-dashed border-[var(--hairline)] px-4 py-5 text-center text-[13px] text-[var(--text-secondary)]">Nothing matches “{filter.trim()}”.</p>
          ) : (
            <ProjectsState model={model} rows={4} variant="table" scan={scan} />
          )}
        </StateSwap>
      </section>

      <aside className="rounded-[18px] bg-[var(--forest)] px-5 py-4 text-white">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[15px] font-semibold">
            <ShieldCheck size={17} aria-hidden /> Isolated preview
          </span>
          {model.lastScan && <small className="text-xs text-[#b8d4c7]">Last scan {model.lastScan}</small>}
        </div>
        <p className="mt-2 text-[13px] text-[#d8f1e0]">Only the renderer comes through the SSH tunnel. Main and preload scripts stay off the Mac.</p>
        <div className="mt-3 flex gap-6 border-t border-white/10 pt-3 text-[13px]">
          <strong className="shrink-0 font-semibold text-[#aae9ba]">Hot reload</strong>
          <span className="text-[#d8f1e0]">Changes show only in that project's own window.</span>
        </div>
      </aside>
    </div>
  );
}
