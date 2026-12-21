import { AlertTriangle, MonitorDot, PlugZap, Radar, ServerOff } from "lucide-react";
import { StateCard } from "../StateCard";
import type { ProjectsModel } from "./model";
import { stateCopy } from "./parts";

function ProjectGhosts({ rows }: { rows: number }) {
  return <ul className="ghost-list">
    {Array.from({ length: rows }, (_, i) => <li key={i} style={{ opacity: Math.max(0.18, 0.9 - i * 0.17) }}>
      <span className="ghost-bar g-mono" />
      <div><span className="ghost-bar" style={{ width: `${42 - (i % 3) * 7}%` }} /><span className="ghost-bar" style={{ width: `${26 + (i % 2) * 9}%` }} /></div>
      <span className="ghost-bar" />
      <span className="g-btn" />
    </li>)}
  </ul>;
}

/**
 * Every state except a list: the panel keeps the shape of the list with placeholder rows behind a
 * small status card. The rows shimmer while scanning and turn warm when the scan failed.
 */
export function GhostState({ model, compact }: { model: ProjectsModel; compact: boolean }) {
  const { phase } = model;
  const copy = stateCopy(model);
  if (!copy) return null;
  const icon = copy.tone === "error" ? AlertTriangle
    : phase.kind === "blocked" ? (phase.reason === "offline" ? ServerOff : phase.reason === "not-pc" ? MonitorDot : PlugZap)
    : Radar;
  return <StateCard icon={icon} title={copy.title} body={copy.body} tone={copy.tone} action={copy.action}
    narrow={compact} ghosts={<ProjectGhosts rows={compact ? 3 : 5} />} />;
}
