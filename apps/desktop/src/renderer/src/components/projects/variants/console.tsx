import { useState } from "react";
import { motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { EASE_OUT } from "@/lib/ease";
import { Button } from "../../motion/button/base";
import { ProjectList, stateCopy, visibleProjects, type BodyProps } from "../parts";
import type { BlockedReason } from "../model";

type Line = { tone?: "ok" | "warn" | "err" | "dim"; text: string };

function linesFor({ model }: BodyProps): Line[] {
  const { phase, hostName } = model;
  const ssh = "ssh " + hostName;
  switch (phase.kind) {
    case "blocked": return ({
      "no-host": [{ tone: "dim", text: "# no PC configured" }, { tone: "warn", text: "Add a host address and SSH user to start." }],
      "not-pc": [{ tone: "dim", text: "# selected host is a VM" }, { tone: "warn", text: "Dev Preview scans WSL on a Windows PC." }],
      approval: [{ text: "$ " + ssh }, { tone: "warn", text: "Host key needs your approval." }],
      offline: [{ text: "$ " + ssh }, { tone: "err", text: "No response. The PC may be asleep or off Tailscale." }],
    } satisfies Record<BlockedReason, Line[]>)[phase.reason];
    case "checking": return [{ text: "$ " + ssh }, { tone: "dim", text: "connecting over Tailscale…" }];
    case "scanning": return [
      { text: "$ " + ssh }, { tone: "ok", text: "connected" },
      { tone: "dim", text: "# scanning WSL loopback ports for Electron Vite renderers" }, { tone: "dim", text: "checking loopback ports for a Vite HMR client…" },
    ];
    case "failed": return [{ tone: "dim", text: "# scanning WSL loopback ports for Electron Vite renderers" }, { tone: "err", text: phase.message }];
    case "empty": return [
      { tone: "dim", text: "# scanning WSL loopback ports for Electron Vite renderers" }, { tone: "ok", text: "scan finished" }, { tone: "dim", text: "0 renderers. Plain Vite servers are skipped." },
    ];
    case "ready": return [];
  }
}

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="console-cmd">
    <code>{command}</code>
    <button type="button" aria-label={"Copy " + command} onClick={() => {
      void navigator.clipboard.writeText(command).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => undefined);
    }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
  </div>;
}

/** Developer-facing: the state is told as the SSH session and scan output, with the next command to run. */
export function ConsoleBody(props: BodyProps) {
  const { model, compact } = props;
  const { phase } = model;
  if (phase.kind === "ready") return <ProjectList projects={visibleProjects(phase.projects, compact)} model={model} compact={compact} />;
  const copy = stateCopy(model)!;
  const busy = phase.kind === "scanning" || phase.kind === "checking";
  const lines = linesFor(props);
  return <div className={"console" + (copy.tone === "error" ? " console-error" : "")}>
    <div className="console-bar" aria-hidden><span /><span /><span /><em>{model.hostName} · WSL</em></div>
    <div className="console-log">
      {lines.map((line, i) => <motion.p key={line.text} className={line.tone ? "c-" + line.tone : undefined}
        initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, ease: EASE_OUT, delay: i * 0.12 }}>
        {line.text}{busy && i === lines.length - 1 && <span className="console-caret" aria-hidden />}
      </motion.p>)}
    </div>
    {!busy && <div className="console-foot">
      <div>
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
      </div>
      {phase.kind === "empty" && !compact && <CopyCommand command="pnpm dev" />}
      {copy.action && <Button size="sm" variant="secondary" onClick={copy.action.run}>{copy.action.label}</Button>}
    </div>}
  </div>;
}
