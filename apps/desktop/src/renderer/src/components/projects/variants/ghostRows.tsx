import { AlertTriangle, MonitorDot, PlugZap, Radar, ServerOff } from "lucide-react";
import { Button } from "../../motion/button/base";
import { ProjectList, stateCopy, visibleProjects, type BodyProps } from "../parts";

/**
 * Ghost rows: the panel always shows the shape of the list. Placeholder rows sit behind a small
 * status card; while scanning they shimmer, and on success real rows take their place.
 */
export function GhostRowsBody({ model, compact }: BodyProps) {
  const { phase } = model;
  if (phase.kind === "ready") return <ProjectList projects={visibleProjects(phase.projects, compact)} model={model} compact={compact} />;
  const copy = stateCopy(model)!;
  const busy = phase.kind === "scanning" || phase.kind === "checking";
  const Icon = copy.tone === "error" ? AlertTriangle
    : phase.kind === "blocked" ? (phase.reason === "offline" ? ServerOff : phase.reason === "not-pc" ? MonitorDot : PlugZap)
    : Radar;
  const rows = compact ? 3 : 5;
  return <div className={"ghosts ghosts-" + copy.tone + (busy ? " ghosts-busy" : "")}>
    <ul className="ghost-list" aria-hidden>
      {Array.from({ length: rows }, (_, i) => <li key={i} style={{ opacity: Math.max(0.18, 0.9 - i * 0.17) }}>
        <span className="g-mono" />
        <div><span style={{ width: `${42 - (i % 3) * 7}%` }} /><span style={{ width: `${26 + (i % 2) * 9}%` }} /></div>
        <span className="g-port" />
        <span className="g-btn" />
      </li>)}
    </ul>
    <div className="ghost-card">
      <span className="ghost-icon" aria-hidden><Icon size={18} className={busy ? "ghost-spin" : undefined} /></span>
      <div>
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
      </div>
      {copy.action && <Button size="sm" variant={copy.tone === "error" ? "secondary" : "primary"} onClick={copy.action.run}>{copy.action.label}</Button>}
    </div>
  </div>;
}
