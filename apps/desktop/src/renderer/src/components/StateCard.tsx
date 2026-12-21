import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./motion/button/base";
import "./states.css";

export type StateTone = "setup" | "wait" | "rest" | "error";

export interface StateCardProps {
  icon: LucideIcon;
  title: string;
  body: string;
  tone: StateTone;
  action?: { label: string; run(): void };
  /** Placeholder content drawn behind the card, in the shape of what will load there. */
  ghosts: ReactNode;
  narrow?: boolean;
  className?: string;
}

/** An empty, waiting or error state that keeps the layout's shape instead of leaving a blank area. */
export function StateCard({ icon: Icon, title, body, tone, action, ghosts, narrow, className = "" }: StateCardProps) {
  const busy = tone === "wait";
  return <div className={`ghosts ghosts-${tone}${busy ? " ghosts-busy" : ""}${narrow ? " ghosts-narrow" : ""} ${className}`}>
    <div aria-hidden>{ghosts}</div>
    <div className="ghost-card">
      <span className="ghost-icon" aria-hidden><Icon size={18} className={busy ? "ghost-spin" : undefined} /></span>
      <div>
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      {action && <Button size="sm" variant={tone === "error" ? "secondary" : "primary"} onClick={action.run}>{action.label}</Button>}
    </div>
  </div>;
}

/** Placeholder folder rows for a disk breakdown. */
export function FolderGhosts({ rows = 6 }: { rows?: number }) {
  return <ul className="folder-ghosts">
    <li><div className="row"><span className="ghost-bar" style={{ width: "34%" }} /><span className="ghost-bar" style={{ width: "8%" }} /></div><span className="ghost-bar" style={{ height: 13 }} /></li>
    {Array.from({ length: rows }, (_, i) => <li key={i} style={{ opacity: Math.max(0.2, 0.85 - i * 0.12) }}>
      <div className="row"><span className="ghost-bar" style={{ width: `${48 - (i % 3) * 9}%` }} /><span className="ghost-bar" style={{ width: "10%" }} /></div>
      <span className="ghost-bar meter" style={{ width: `${92 - i * 12}%` }} />
    </li>)}
  </ul>;
}
