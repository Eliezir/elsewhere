import type { PowerAction } from "@vmc/shared";
import type { ReactNode } from "react";
import { HoldButton } from "@/components/HoldButton";
import { WakeButton } from "@/components/WakeButton";
import { clockTime } from "@/lib/connection";
import { POWER_LABEL, usePower } from "@/lib/usePower";
import { ResultLine } from "@/components/ui";

const ACTIONS: readonly PowerAction[] = ["sleep", "shutdown", "restart"];

const ICON: Record<PowerAction, ReactNode> = {
  sleep: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  shutdown: (
    <>
      <path d="M12 3v8" />
      <path d="M6.3 6.8a8 8 0 1 0 11.4 0" />
    </>
  ),
  restart: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v5h-5" />
    </>
  ),
};

function Icon({ action }: { action: PowerAction }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5 shrink-0" aria-hidden="true">
      {ICON[action]}
    </svg>
  );
}

/**
 * Sleep / shut down / restart (press and hold), and wake when the PC is away. Progress and the real
 * error show as a result line under the buttons, so a press never just flashes and resets.
 */
export function PowerControls({ compact = false }: { compact?: boolean }) {
  const { profile, reachable, sleep, step, setStep, run, going, away } = usePower();
  const wake = <WakeButton profile={profile} primary showWhileIdle={!reachable} off={away === "shutdown"} />;
  const note = "text-xs leading-snug text-[var(--text-secondary)]";

  const render = (content: ReactNode) => <div className="flex flex-col gap-3">{content}{wake}</div>;
  if (!reachable) {
    if (sleep) {
      const since = sleep.at === null ? "" : ` since ${clockTime(sleep.at)}`;
      return render(<ResultLine variant="filled" state="success" message={sleep.state === "probably" ? `${profile.name} is probably asleep. Automatic sleep was on and it left the network.` : since ? `${profile.name} has been asleep${since}.` : `${profile.name} is asleep.`} />);
    }
    return render(<ResultLine variant="filled" state={away ? "success" : "warning"} message={
      away ? `${profile.name} is ${away === "sleep" ? "asleep" : away === "restart" ? "restarting" : "off"}.` : `${profile.name} isn't reachable.`
    } />);
  }

  if (going !== null) return render(<ResultLine variant="filled" state="success" message={`${POWER_LABEL[going].ing}… ${profile.name} goes offline in a moment.`} />);

  const busy = step.kind === "busy" ? step : null;

  if (busy) {
    return render(
      <div className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--inset)] p-4">
        <ResultLine state="warning" message={`Still running: ${busy.reason}. Doing this now cuts it off.`} />
        <div className="flex items-center gap-3">
          <HoldButton tone="danger" onConfirm={() => void run(busy.action, true)} holdingLabel="Keep holding…" className="!px-3.5 !py-1.5 text-xs">
            {`Hold to ${POWER_LABEL[busy.action].verb.toLowerCase()} anyway`}
          </HoldButton>
          <button type="button" onClick={() => setStep({ kind: "idle" })} className="ui-pressable no-drag rounded-full px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  const working = step.kind === "working";
  return render(
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-3 gap-2">
        {ACTIONS.map((action) => (
          <HoldButton key={action} disabled={working} onConfirm={() => void run(action, false)} holdingLabel="Hold…" className={`!rounded-[12px] !px-1 text-xs ${compact ? "!py-1.5" : "!py-2.5"}`}>
            <span className="flex flex-col items-center gap-1">
              <Icon action={action} />
              {POWER_LABEL[action].verb}
              <span className="text-[9px] font-normal uppercase leading-none tracking-wider text-[var(--text-muted)]">hold</span>
            </span>
          </HoldButton>
        ))}
      </div>
      {working ? (
        <ResultLine state="loading" message="Sending the command…" />
      ) : step.kind === "error" ? (
        <ResultLine state="error" message={step.message} />
      ) : (
        <p className={note}>Press and hold a button for about a second. Shut down and restart warn on the PC for 30 s.</p>
      )}
    </div>
  );
}
