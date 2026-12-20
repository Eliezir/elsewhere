import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitBranch, PanelsTopLeft, RefreshCw } from "lucide-react";
import type { DevPreviewCandidate } from "@vmc/shared";
import { useLinkStatus } from "@/data/hooks";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionState, lastReading, profileKey } from "@/lib/connection";
import { useSettings } from "@/lib/settings";
import { useNavigate } from "@/lib/nav-context";
import { projectIdentity, previewFor } from "@/lib/preview";
import { Button } from "./motion/button/base";

export function Projects({ compact = false }: { compact?: boolean }) {
  const [settings] = useSettings();
  const go = useNavigate();
  const host = activeOf(settings);
  const target = { host: host.host.trim(), user: host.user.trim() };
  const state = connectionState(host, useLinkStatus());
  const available = hostKind(host) === "pc" && state === "ok";
  const key = profileKey(host);
  const [opening, setOpening] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const query = useQuery({
    queryKey: ["electron-projects", key],
    enabled: available,
    queryFn: async ({ signal }) => {
      const result = await window.api.scanDevPreviews();
      const scan = previewFor(result, target);
      if (!signal.aborted && scan) {
        // Only share the count with the tray. Paths and Git refs stay in memory.
        try { localStorage.setItem("elsewhere:previews", JSON.stringify({ key, count: scan.candidates.length, at: Date.now() })); } catch { /* Optional. */ }
      }
      return result;
    },
    staleTime: 30_000, retry: false, refetchInterval: 60_000,
  });
  const scan = available && !query.isError ? previewFor(query.data, target) : null;
  const projects = scan?.candidates ?? [];
  const visible = compact ? projects.slice(0, 3) : projects;

  async function open(candidate: DevPreviewCandidate) {
    if (!scan || opening !== null) return;
    setOpening(candidate.port);
    setMessage("");
    const result = await window.api.openDevPreview({ target: scan.target, candidate })
      .catch(() => ({ status: "unavailable" as const, message: "The preview could not open." }));
    setMessage(result.status === "opened" ? "Preview opened on port " + candidate.port + "." : result.message);
    setOpening(null);
  }

  const empty = state === "empty" ? "Add your PC to find running projects."
    : hostKind(host) !== "pc" ? "Select a Windows PC with WSL to find Electron projects."
    : state === "checking" ? "Checking the SSH connection…"
    : !available ? "Connect to your PC to see running projects."
    : query.isFetching ? "Looking for Electron renderers in WSL…"
    : query.data?.status === "unavailable" ? query.data.message
    : !scan ? "Scan unavailable. Check the connection and try again."
    : "No renderers found. Start Electron Vite or an opted-in headless renderer in WSL.";

  return <section className="projects" aria-label="Running projects">
    <div className="panel-head">
      <h2>{compact ? "Running projects" : "Dev Preview"}</h2>
      <Button size="sm" variant="secondary" onClick={() => { setMessage(""); void query.refetch(); }}
        disabled={!available || query.isFetching || opening !== null}>
        <RefreshCw size={14} className={query.isFetching ? "animate-spin" : ""} />{query.isFetching ? "Scanning…" : "Scan WSL"}
      </Button>
    </div>
    {!compact && <p>Open a renderer in its own Mac window. Hot reload stays with that project. Main and preload scripts stay off the Mac.</p>}
    {!visible.length ? <div className="project-empty">
      <PanelsTopLeft size={26} aria-hidden />
      <p role="status">{empty}</p>
      {!available && state !== "checking" && <Button size="sm" onClick={() => go("settings")}>Connection settings</Button>}
    </div> : <ul className="project-list">
      {visible.map((project) => {
        const identity = projectIdentity(project);
        return <li key={project.port}>
          <span className={"monogram mark-" + identity.color} aria-hidden>{identity.initials}</span>
          <div className="min-w-0">
            <strong className="truncate block" title={project.cwd}>{identity.name}</strong>
            <span className="ref"><GitBranch size={13} /><span className="truncate" title={identity.ref}>{identity.ref}</span></span>
            {!compact && <small className="truncate block" title={project.cwd}>{project.cwd}</small>}
          </div>
          <code>:{project.port}</code>
          <Button variant="outline" size="sm" aria-label={"Open preview for " + identity.name + " on port " + project.port}
            disabled={opening !== null} onClick={() => void open(project)}>{opening === project.port ? "Opening…" : "Open preview"}</Button>
        </li>;
      })}
    </ul>}
    <div className="project-foot">
      <small role="status">{message || (scan ? "Last scan " + lastReading(query.dataUpdatedAt) : "")}</small>
      {compact && projects.length > visible.length && <button onClick={() => go("devPreview")}>View all {projects.length} projects →</button>}
    </div>
  </section>;
}
