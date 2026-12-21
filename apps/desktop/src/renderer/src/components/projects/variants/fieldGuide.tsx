import { AlertTriangle, Moon, RefreshCw } from "lucide-react";
import retro from "@/assets/retro.png";
import { Button } from "../../motion/button/base";
import { ProjectList, SkeletonRows, stateCopy, visibleProjects, type BodyProps } from "../parts";

const STEPS = [
  { title: "Start the dev server", body: <>Run <code>pnpm dev</code> (Electron Vite) in a Git checkout inside WSL.</> },
  { title: "One port per project", body: <>Each renderer needs its own IPv4 loopback port, such as <code>5173</code> and <code>5174</code>.</> },
  { title: "Scan WSL", body: <>Headless renderers need the opt-in script first. See Renderer setup in the README.</> },
];

/**
 * Illustration-led: the Done. dinosaur sets the tone of each state, with a title, one sentence,
 * the action that fixes it, and setup steps where the user has something to do.
 */
export function FieldGuideBody({ model, compact }: BodyProps) {
  const { phase } = model;
  if (phase.kind === "ready") return <ProjectList projects={visibleProjects(phase.projects, compact)} model={model} compact={compact} />;
  if (phase.kind === "scanning" || phase.kind === "checking") {
    return <div className="guide-wait">
      <SkeletonRows count={compact ? 3 : 4} compact={compact} />
      <p className="guide-wait-note"><RefreshCw size={13} className="animate-spin" aria-hidden />{phase.kind === "checking" ? "Checking SSH to " + model.hostName + "…" : "Scanning WSL for Electron renderers…"}</p>
    </div>;
  }
  const copy = stateCopy(model)!;
  const error = copy.tone === "error";
  const asleep = phase.kind === "blocked" && phase.reason === "offline";
  return <div className={"guide guide-" + copy.tone + (asleep ? " guide-asleep" : "") + (compact ? " guide-compact" : "")}>
    <div className="guide-art" aria-hidden>
      {error ? <AlertTriangle size={compact ? 30 : 40} /> : <img src={retro} alt="" />}
      {asleep && <span className="guide-badge"><Moon size={14} /></span>}
    </div>
    <div className="guide-copy">
      <h3>{copy.title}</h3>
      <p>{copy.body}</p>
      <div className="guide-actions">
        {copy.action && <Button size="sm" variant={error ? "secondary" : "primary"} onClick={copy.action.run}>{copy.action.label}</Button>}
        {error && <Button size="sm" variant="ghost" onClick={model.openSettings}>Connection settings</Button>}
      </div>
      {phase.kind === "empty" && !compact && <ol className="guide-steps">
        {STEPS.map((step, i) => <li key={step.title}><span>{i + 1}</span><div><strong>{step.title}</strong><p>{step.body}</p></div></li>)}
      </ol>}
    </div>
  </div>;
}
