import { Gamepad2 } from "lucide-react";
import { Button } from "@/components/controls";
import { Pill } from "@/components/Tile";
import { ResultLine } from "@/components/ui";
import { Collapse } from "@/components/projects/motion";
import type { useGamingMode } from "@/lib/useGamingMode";

/**
 * PC mode controls (Home → PC mode). The confirmation opens in place with an animated height;
 * the start button shows its progress and the real error stays under it.
 */
export function GamingModeCard({ control }: { control: ReturnType<typeof useGamingMode> }) {
  const { profile, reachable, gaming, stopping, step, setStep, start } = control;
  const asking = step.kind === "confirm" || step.kind === "working" || step.kind === "busy";
  const status = gaming ? "Game requested" : stopping ? "Stopping…" : reachable ? "WSL online" : "Unknown";
  const note = "text-[13px] leading-relaxed text-[var(--text-secondary)]";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 py-3">
        <span aria-hidden className="grid size-9 place-items-center rounded-[10px] bg-[var(--inset)] text-[var(--accent)]">
          <Gamepad2 size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{`Mode on ${profile.name}`}</div>
          <p className="text-xs text-[var(--text-secondary)]">
            {stopping
              ? `Stopping WSL and Lan Mouse on ${profile.name}. It goes offline in a few seconds and comes back in dev mode the next time the PC is turned on.`
              : gaming
                ? `Gaming mode was requested on ${profile.name}. SSH is offline. The Windows mode cannot be confirmed from this Mac.`
                : `Gaming mode stops WSL and Lan Mouse on ${profile.name} to free memory for games.`}
          </p>
        </div>
        <Pill tone={gaming || stopping ? "warn" : "ok"}>{status}</Pill>
      </div>

      {!gaming && !stopping && (
        <>
          <Collapse open={asking}>
            <div className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--inset)] p-4">
              <p className={note}>
                {step.kind === "busy"
                  ? `Something is still running: ${step.reason}. Stopping now cuts it off.`
                  : `This closes Lan Mouse and stops WSL on ${profile.name}. You lose remote access to it until the PC is turned on again.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={step.kind === "busy" ? "danger" : "primary"}
                  size="sm"
                  state={step.kind === "working" ? "loading" : "idle"}
                  loadingLabel="Stopping WSL…"
                  onClick={() => void start(step.kind === "busy")}
                >
                  {step.kind === "busy" ? "Stop anyway" : "Start gaming mode"}
                </Button>
                <Button variant="outline" size="sm" disabled={step.kind === "working"} onClick={() => setStep({ kind: "idle" })}>
                  Cancel
                </Button>
              </div>
              <ResultLine className="empty:hidden" state={step.kind === "working" ? "loading" : "idle"} message={`Stopping WSL and Lan Mouse on ${profile.name}…`} />
            </div>
          </Collapse>
          {!asking && (
            <div className="flex flex-col gap-2">
              <Button variant="outline" className="self-start" disabled={!reachable} onClick={() => setStep({ kind: "confirm" })}>
                Gaming mode…
              </Button>
              {!reachable && <p className="text-xs text-[var(--text-secondary)]">{`${profile.name} isn't reachable, so its mode can't change from here.`}</p>}
            </div>
          )}
          <ResultLine className="empty:hidden" state={step.kind === "error" ? "error" : "idle"} message={step.kind === "error" ? step.message : undefined} />
        </>
      )}
    </div>
  );
}
