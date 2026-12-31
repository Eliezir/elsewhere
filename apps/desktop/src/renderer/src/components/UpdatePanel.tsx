import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/controls";
import { useAppVersion, useNewVersion } from "@/data/hooks";
import { Panel } from "@/views/overview/parts";

/** The packages aren't signed, so both systems ask one more time. */
const STEPS = {
  darwin: [
    "Download it, then quit Elsewhere: right-click its menu bar icon and choose Quit. Closing the window isn't enough.",
    "Open the downloaded file, drag Elsewhere into Applications, and choose Replace.",
    "If macOS blocks the first start, open System Settings, Privacy & Security, and choose Open Anyway.",
  ],
  win32: [
    "Download it and open the file. The installer closes Elsewhere and replaces it.",
    "If Windows shows a warning, choose More info, then Run anyway.",
  ],
} as const;

export function UpdatePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const next = useNewVersion();
  const current = useAppVersion();
  const [started, setStarted] = useState(false);
  const mac = window.api.platform === "darwin";
  return (
    <Panel title={next ? `Elsewhere ${next.version} is out` : "You're up to date"} open={open} onClose={onClose}
      description={next ? `This computer has ${current ?? "an older version"}. Your settings and pairings stay.` : `This computer has ${current ?? "the newest version"}.`}>
      {next && (
        <>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-relaxed text-[var(--text-secondary)] marker:font-semibold marker:text-[var(--text-primary)]">
            {STEPS[mac ? "darwin" : "win32"].map((step) => <li key={step}>{step}</li>)}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Download size={16} aria-hidden />} onClick={() => { setStarted(true); void window.api.openNewVersion("download"); }}>
              {next.download ? `Download for ${mac ? "Mac" : "Windows"}` : "Open the download page"}
            </Button>
            {next.download && <Button variant="outline" onClick={() => void window.api.openNewVersion("page")}>What's new</Button>}
          </div>
          <p className="min-h-4 text-xs text-[var(--text-secondary)]" role="status">{started && (next.download ? "The download started in your browser." : "It opened in your browser.")}</p>
        </>
      )}
    </Panel>
  );
}
