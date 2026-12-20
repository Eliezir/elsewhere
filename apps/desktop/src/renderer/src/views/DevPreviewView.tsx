import type { DevPreviewCandidate, DevPreviewList } from "@vmc/shared";
import { useRef, useState } from "react";
import { Button } from "@/components/controls";
import { Tile } from "@/components/Tile";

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
        Find running Electron Vite renderers on the selected Windows host. Open each in a separate isolated window with hot reload. The project's native Electron features are not loaded.
      </p>
      {scan?.status === "unavailable" && <p className="mt-3" role="status">{scan.message}</p>}
      {scan?.status === "ready" && !scan.candidates.length && <p className="mt-3">No Electron Vite renderer found. Start a dev server in a Git checkout on WSL and scan again.</p>}
      {scan?.status === "ready" && scan.candidates.length > 0 && <ul className="mt-4 divide-y divide-white/5">
        {scan.candidates.map((candidate) => <li key={candidate.port} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <div className="font-medium">{candidate.cwd.split("/").at(-1)} · WSL {candidate.port}</div>
            <div className="truncate text-xs text-[var(--text-secondary)]" title={candidate.cwd}>{candidate.cwd}</div>
          </div>
          <Button disabled={busy || opening !== null} onClick={() => void open(candidate)}>{opening === candidate.port ? "Opening…" : "Open preview"}</Button>
        </li>)}
      </ul>}
      <p className="mt-3 text-xs" aria-live="polite">{message}</p>
    </Tile>
  </div>;
}
