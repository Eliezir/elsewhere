/* Dev-only variant lab for the running-projects panel. Labels here are developer chrome, not product copy. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DevPreviewCandidate } from "@vmc/shared";
import { ProjectsModelOverride, type ProjectsModel, type ProjectsPhase } from "@/components/projects/model";
import { PROJECT_VARIANTS, ProjectsVariant, type ProjectVariantId } from "@/components/projects/variants";
import { DevToolbar, useLabParams, type LabControl } from "./DevToolbar";

const ref = (name: string) => ({ kind: "branch" as const, name });
const SAMPLE: DevPreviewCandidate[] = [
  { port: 5173, pid: 4101, cwd: "/home/dev/code/notes-desktop", gitRef: ref("feat/offline-sync") },
  { port: 5174, pid: 4102, cwd: "/home/dev/code/pixel-studio", gitRef: ref("main") },
  { port: 5175, pid: 4103, cwd: "/home/dev/code/budget-app", gitRef: { kind: "detached", commit: "9f2c41a" } },
  { port: 5176, pid: 4104, cwd: "/home/dev/code/field-recorder", gitRef: { kind: "unknown" } },
  { port: 5177, pid: 4105, cwd: "/home/dev/code/map-tiles", gitRef: ref("fix/zoom-jank") },
  { port: 5178, pid: 4106, cwd: "/home/dev/code/invoice-kit", gitRef: ref("release/2.4") },
  { port: 5179, pid: 4107, cwd: "/home/dev/code/chat-client", gitRef: ref("main") },
  { port: 5180, pid: 4108, cwd: "/home/dev/code/photo-sorter", gitRef: ref("spike/vision") },
];
const LONG: DevPreviewCandidate = {
  port: 51999, pid: 4200, cwd: "/home/dev/code/clients/very-long-organisation-name/an-extremely-long-electron-project-name-for-truncation",
  gitRef: ref("feature/a-branch-name-that-keeps-going-to-test-truncation-in-the-row"),
};

const STATES = {
  "no-host": { kind: "blocked", reason: "no-host" },
  "not-pc": { kind: "blocked", reason: "not-pc" },
  approval: { kind: "blocked", reason: "approval" },
  offline: { kind: "blocked", reason: "offline" },
  checking: { kind: "checking" },
  scanning: { kind: "scanning" },
  failed: { kind: "failed", message: "SSH closed the connection during the scan (exit 255). Check that WSL is running and try again." },
  empty: { kind: "empty" },
  one: { kind: "ready", projects: SAMPLE.slice(0, 1), refreshing: false },
  some: { kind: "ready", projects: SAMPLE.slice(0, 3), refreshing: false },
  many: { kind: "ready", projects: SAMPLE, refreshing: false },
  long: { kind: "ready", projects: [LONG, ...SAMPLE.slice(0, 2)], refreshing: false },
} satisfies Record<string, ProjectsPhase>;
const phaseFor = (state: string): ProjectsPhase => (STATES as Record<string, ProjectsPhase>)[state] ?? STATES.empty;

const CONTROLS: LabControl[] = [
  { key: "variant", label: "Design", options: PROJECT_VARIANTS.map((v) => ({ value: v.id, label: v.name })), default: "guide", cycle: true },
  { key: "state", label: "State", default: "empty", options: [
    { value: "no-host", label: "No host" }, { value: "not-pc", label: "VM host" }, { value: "approval", label: "Approval" },
    { value: "offline", label: "Offline" }, { value: "checking", label: "Checking" }, { value: "scanning", label: "Scanning" },
    { value: "failed", label: "Failed" }, { value: "empty", label: "None" }, { value: "one", label: "1" },
    { value: "some", label: "3" }, { value: "many", label: "8" }, { value: "long", label: "Long" },
  ] },
  { key: "page", label: "Page", default: "devPreview", options: [{ value: "devPreview", label: "Dev Preview" }, { value: "overview", label: "Home" }] },
];

function useSimulatedModel(state: string): [ProjectsModel, () => void] {
  const base = phaseFor(state);
  const [override, setOverride] = useState<ProjectsPhase | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [footnote, setFootnote] = useState("");
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { setOverride(null); setFootnote(""); }, [state]);
  const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };

  const phase = override ?? base;
  // A scan from a blocked state cannot run; from anywhere else it plays scanning, then lands on the selected state
  // (or on 3 projects when the selected state is itself a loading state).
  const play = () => {
    setFootnote("");
    setOverride(base.kind === "ready" ? { ...base, refreshing: true } : { kind: "scanning" });
    later(1400, () => setOverride(base.kind === "scanning" || base.kind === "checking" ? STATES.some : null));
  };
  const model: ProjectsModel = {
    phase,
    hostName: "WSL PC",
    footnote: footnote || (phase.kind === "ready" || phase.kind === "empty" ? "Last scan Dec 21, 9:48 AM" : ""),
    opening,
    canScan: phase.kind !== "blocked" && phase.kind !== "checking" && phase.kind !== "scanning" && opening === null,
    scanning: phase.kind === "scanning" || (phase.kind === "ready" && phase.refreshing),
    rescan: play,
    open: (candidate) => {
      setOpening(candidate.port);
      later(700, () => { setOpening(null); setFootnote("Preview opened on port " + candidate.port + "."); });
    },
    openSettings: () => setFootnote("(Lab) Would open Settings → Connection."),
  };
  return [model, play];
}

export default function ProjectsLab({ children }: { children: (page: string) => ReactNode }) {
  const [values, set] = useLabParams(CONTROLS);
  const [run, setRun] = useState(0);
  const [model, play] = useSimulatedModel(values.state ?? "empty");
  const variant = values.variant as ProjectVariantId;
  const content = useMemo(() => children(values.page ?? "devPreview"), [children, values.page]);
  return <ProjectsVariant.Provider value={variant}>
    <ProjectsModelOverride.Provider value={model}>
      <div key={`${values.page}-${run}`} className="contents">{content}</div>
      <DevToolbar controls={CONTROLS} values={values} onChange={set} actions={[
        { key: "scan", label: "Play scan", onClick: play },
        { key: "restart", label: "Restart", onClick: () => setRun((r) => r + 1) },
      ]} />
    </ProjectsModelOverride.Provider>
  </ProjectsVariant.Provider>;
}
