import type { DevPreviewCandidate, DevPreviewList } from "@vmc/shared";
import { useRef, useState } from "react";
import { Button } from "@/components/controls";
import { Tile } from "@/components/Tile";

const marks = [
  "border-sky-400/25 bg-sky-400/15 text-sky-200",
  "border-emerald-400/25 bg-emerald-400/15 text-emerald-200",
  "border-amber-400/25 bg-amber-400/15 text-amber-200",
  "border-indigo-400/25 bg-indigo-400/15 text-indigo-200",
] as const;

function projectMark(name: string) {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words.length > 1
    ? words.slice(0, 2).map((word) => [...word][0]).join("")
    : [...(words[0] ?? "")].slice(0, 2).join("");
  const color = [...name].reduce((seed, character) => (seed * 31 + character.codePointAt(0)!) >>> 0, 0);
  return { initials: initials.toUpperCase() || "DP", color: marks[color % marks.length]! };
}

function GitRefLabel({ gitRef }: { gitRef: DevPreviewCandidate["gitRef"] }) {
  const label = gitRef.kind === "branch" ? gitRef.name
    : gitRef.kind === "detached" ? `Detached · ${gitRef.commit}` : "Branch unavailable";
  const description = gitRef.kind === "branch" ? `Git branch: ${gitRef.name}` : label;
  return <span
    title={description}
    className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-[var(--hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
  >
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" className="size-3.5 shrink-0">
      <path d="M4 4.5v6M4 10.5c0-4 7-2.5 7-6" />
      <circle cx="4" cy="3" r="1.5" /><circle cx="4" cy="12.5" r="1.5" /><circle cx="11" cy="3" r="1.5" />
    </svg>
    <span className="truncate font-mono">{gitRef.kind === "branch" && <span className="sr-only">Git branch: </span>}{label}</span>
  </span>;
}

export function DevPreviewView() {
  const [scan, setScan] = useState<DevPreviewList | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);

  async function refresh() {
    setBusy(true);
    setMessage("");
    const request = ++sequence.current;
    const result = await window.api.scanDevPreviews().catch(() => ({ status: "unavailable" as const, message: "The preview scan failed." }));
    if (request === sequence.current) {
      setScan(result);
      setBusy(false);
    }
  }

  async function open(candidate: DevPreviewCandidate) {
    if (scan?.status !== "ready" || opening !== null || busy) return;
    setOpening(candidate.port);
    const result = await window.api.openDevPreview({ target: scan.target, candidate })
      .catch(() => ({ status: "unavailable" as const, message: "The preview could not open." }));
    setMessage(result.status === "opened" ? `Preview opened for port ${candidate.port}.` : result.message);
    setOpening(null);
  }

  return <div className="h-full overflow-y-auto pb-1">
    <Tile index={0} title="Dev Preview" action={<Button onClick={() => void refresh()} disabled={busy || opening !== null}>{busy ? "Scanning…" : "Scan WSL"}</Button>}>
      <p className="text-xs text-[var(--text-secondary)]">
        Find running Electron renderers on the selected Windows host. Open each in a separate isolated window with hot reload. The project's native Electron features are not loaded.
      </p>
      {scan?.status === "unavailable" && <p className="mt-3" role="status">{scan.message}</p>}
      {scan?.status === "ready" && !scan.candidates.length && <p className="mt-3">No Electron renderer found. Start an Electron Vite or opted-in headless renderer in WSL and scan again.</p>}
      {scan?.status === "ready" && scan.candidates.length > 0 && <ul aria-label="Running Electron projects" className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3">
        {scan.candidates.map((candidate) => {
          const name = candidate.cwd.split("/").filter(Boolean).at(-1) ?? "Electron";
          const mark = projectMark(name);
          const titleId = `dev-preview-${candidate.port}-title`;
          const openId = `dev-preview-${candidate.port}-open`;
          return <li key={candidate.port} className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--inset)] p-3">
            <div className="flex min-w-0 items-center gap-3">
              <div aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-lg border text-sm font-semibold tracking-tight ${mark.color}`}>
                {mark.initials}
              </div>
              <div className="min-w-0">
                <h3 id={titleId} className="truncate text-sm font-semibold" title={name}>{name}</h3>
                <p className="truncate text-xs text-[var(--text-secondary)]" title={candidate.cwd} dir="ltr">{candidate.cwd}</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <GitRefLabel gitRef={candidate.gitRef} />
              <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-secondary)]">WSL {candidate.port}</span>
            </div>
            <div className="mt-auto">
              <Button id={openId} aria-labelledby={`${openId} ${titleId}`} disabled={busy || opening !== null} onClick={() => void open(candidate)}>{opening === candidate.port ? "Opening…" : "Open preview"}</Button>
            </div>
          </li>;
        })}
      </ul>}
      <p className="mt-3 text-xs" aria-live="polite">{message}</p>
    </Tile>
  </div>;
}
