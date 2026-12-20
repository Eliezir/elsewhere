import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";
import type { useGamingMode } from "@/lib/useGamingMode";

export function GamingModeCard({ control }: { control: ReturnType<typeof useGamingMode> }) {
  const { profile, reachable, gaming, stopping, step, setStep, start } = control;

  return (
    <Tile index={5} title="PC mode" action={<Pill tone={gaming || stopping ? "warn" : "ok"}>{gaming ? "Game requested" : stopping ? "Stopping…" : reachable ? "WSL online" : "Unknown"}</Pill>}>
      {stopping ? (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{`Stopping WSL and Lan Mouse on ${profile.name}. It goes offline in a few seconds and comes back in dev mode the next time the PC is turned on.`}</p>
      ) : gaming ? (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{`Gaming mode was requested on ${profile.name}. SSH is offline. The Windows mode cannot be confirmed from this Mac.`}</p>
      ) : step.kind === "confirm" || step.kind === "working" || step.kind === "busy" ? (
        <div className="space-y-2.5">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {step.kind === "busy"
              ? `Something is still running: ${step.reason}. Stopping now cuts it off.`
              : `This closes Lan Mouse and stops WSL on ${profile.name}. You lose remote access to it until the PC is turned on again.`}
          </p>
          <div className="flex gap-2">
            <Button variant={step.kind === "busy" ? "danger" : "primary"} disabled={step.kind === "working"} onClick={() => void start(step.kind === "busy")}>
              {step.kind === "working" ? "Stopping…" : step.kind === "busy" ? "Stop anyway" : "Start gaming mode"}
            </Button>
            <Button disabled={step.kind === "working"} onClick={() => setStep({ kind: "idle" })}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{`Gaming mode stops WSL and Lan Mouse on ${profile.name} to free memory for games.`}</p>
          <Button disabled={!reachable} onClick={() => setStep({ kind: "confirm" })}>
            Gaming mode
          </Button>
          {step.kind === "error" && <p className="text-xs text-[var(--warn)]">{step.message}</p>}
        </div>
      )}
    </Tile>
  );
}
