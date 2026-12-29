import { PowerOff } from "lucide-react";
import { FINISH_MINUTES, type ShutdownStatus } from "@vmc/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/controls";
import { ResultLine, useAction } from "@/components/ui";
import { useShutdownStatus } from "@/data/hooks";
import { waitsText } from "@/lib/finish";

/** Warning Windows shows before it turns off. */
const GRACE_SECONDS = 60;

/** "I'm going to bed": shuts the PC down one time, once no agent or build is left running. One click, on Home and in the menu bar. */
export function FinishShutdown({ host, user, name, tray = false }: { host: string; user: string; name: string; tray?: boolean }) {
  const client = useQueryClient();
  const target = { host: host.trim(), user: user.trim() };
  const status = useShutdownStatus(host, user).data;
  const change = async (work: Promise<ShutdownStatus>, armed: boolean) => {
    const result = await work;
    if (!result.reachable) throw new Error(result.error ?? `Couldn't reach ${name}.`);
    if ((result.state !== "off") !== armed) throw new Error(`${name} didn't take the change. Try again.`);
    client.setQueryData(["shutdown-status", target.host, target.user], result);
  };
  const arm = useAction(() => change(window.api.armShutdown({ target, idleMinutes: FINISH_MINUTES, graceSeconds: GRACE_SECONDS, action: "shutdown", once: true }), true));
  const cancel = useAction(() => change(window.api.disarmShutdown({ target }), false));
  const on = status?.once === true && status.state !== "off";
  const action = on ? cancel : arm;
  return (
    <div className={tray ? undefined : "rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)]"}>
      <div className={tray ? "tray-row" : "flex items-center gap-3 px-4 py-3"}>
        <PowerOff size={17} className="shrink-0 text-[var(--accent)]" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold leading-snug">{on ? "Shuts down when finished" : "Shut down when finished"}</div>
          <div className="text-[11.5px] leading-snug text-[var(--text-secondary)]" aria-live="polite">{on ? waitsText(status) : tray ? "One time, once nothing is running" : `One time, once no agent or build has run for ${FINISH_MINUTES} minutes.`}</div>
        </div>
        {on ? <Button size="sm" variant={status.state === "counting-down" ? "primary" : "outline"} state={cancel.buttonState} loadingLabel="Cancelling…" successLabel="Cancelled" onClick={() => void cancel.run()}>{status.state === "counting-down" ? "Keep it on" : "Cancel"}</Button>
          : <Button size="sm" variant="outline" state={arm.buttonState} loadingLabel="Turning on…" successLabel="On" aria-label="Shut down when finished" disabled={!status?.reachable} onClick={() => void arm.run()}>Turn on</Button>}
      </div>
      {action.state === "error" && <div className="border-none px-3 pb-2.5"><ResultLine state="error" message={action.message} /></div>}
    </div>
  );
}
