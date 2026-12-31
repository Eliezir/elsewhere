import { useFarWake, useLinkStatus } from "@/data/hooks";
import { MacAddressSchema, VmTargetSchema, type WakeCheckResult } from "@vmc/shared";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/controls";
import { ResultLine } from "@/components/ui";
import type { HostProfile } from "@/lib/settings";
import { wakeThenWaitForConnection } from "@/lib/wakeReconnect";

type Step =
  | { status: "idle" | "sending" | "checking" }
  | { status: "waiting"; far: string | null; problem: string | null }
  | { status: "failed"; message: string }
  | { status: "done"; result: WakeCheckResult; woke: boolean; problem: string | null };
type Props = { profile: HostProfile; primary?: boolean; showWhileIdle?: boolean; /** The PC was shut down rather than put to sleep. */ off?: boolean };

// Remount per host and credentials so results cannot follow a profile switch.
export function WakeButton(props: Props) {
  const { id, host, user, mac } = props.profile;
  return <TargetWake key={JSON.stringify([id, host, user, mac])} {...props} />;
}

function TargetWake({ profile, primary = false, showWhileIdle = true, off = false }: Props) {
  const link = useLinkStatus();
  const far = useFarWake(profile.id);
  const [step, setStep] = useState<Step>({ status: "idle" });
  const busy = useRef(false);
  const watch = useRef<AbortController | null>(null);
  useEffect(() => () => {
    const running = watch.current;
    watch.current = null;
    running?.abort();
  }, []);
  const target = VmTargetSchema.safeParse({ host: profile.host.trim(), user: profile.user.trim() });
  const nearby = MacAddressSchema.safeParse(profile.mac).success;
  const ready = nearby || Boolean(far?.length);
  const name = profile.name || "The PC";

  const wake = async () => {
    if (busy.current || !ready || !target.success || !link.canWake) return;
    const controller = new AbortController();
    watch.current = controller;
    busy.current = true;
    setStep({ status: "sending" });
    let problem: string | null = null;
    const result = await wakeThenWaitForConnection(
      () => window.api.wakeHost({ profileId: profile.id }),
      () => window.api.checkWakeConnection(target.data),
      controller.signal,
      (sent) => {
        problem = sent.error;
        setStep({ status: "waiting", far: sent.helper ? "Your home helper" : sent.alexa ? "Alexa" : null, problem });
      },
    );
    if (watch.current !== controller) return;
    watch.current = null;
    busy.current = false;
    if (result.status === "send-failed") setStep({ status: "failed", message: result.message });
    else if (result.status === "cancelled") setStep({ status: "idle" });
    else setStep({ status: "done", result, woke: true, problem });
  };

  const check = async () => {
    if (busy.current || !target.success) return;
    busy.current = true;
    setStep({ status: "checking" });
    const result = await window.api.checkWakeConnection(target.data)
      .catch((): WakeCheckResult => ({ status: "unconfirmed", message: `Couldn't check whether ${name} is on.` }));
    busy.current = false;
    setStep({ status: "done", result, woke: false, problem: null });
  };

  if (!showWhileIdle && step.status === "idle") return null;

  const waking = step.status === "sending" || step.status === "waiting";
  const done = step.status === "done" ? step.result : null;
  const verb = off ? "Turn on" : "Wake";
  const line: { state: "idle" | "loading" | "success" | "warning" | "error"; message?: string } =
    step.status === "sending" ? { state: "loading", message: "Sending the wake request…" }
    : step.status === "waiting" ? { state: "loading", message: step.far ? `${step.far} got it. Waiting for ${name} to answer…` : `Sent on this network. Waiting for ${name} to answer…` }
    : step.status === "checking" ? { state: "loading", message: `Checking ${name}…` }
    : step.status === "failed" ? { state: "error", message: step.message }
    : done?.status === "confirmed" ? { state: "success", message: `${name} is on.` }
    : done?.status === "approval" ? { state: "warning", message: `${name} answered, but Tailscale SSH needs your approval.` }
    : done?.status === "unconfirmed" ? { state: "warning", message: done.message }
    : { state: "idle" };
  const problem = (step.status === "waiting" || (step.status === "done" && done?.status !== "confirmed")) ? step.problem : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {link.canWake && <Button size="sm" variant={primary ? "primary" : "outline"} state={waking ? "loading" : step.status === "done" && step.woke && done?.status === "confirmed" ? "success" : "idle"}
          loadingLabel={step.status === "sending" ? "Sending…" : "Waiting…"} successLabel="On"
          disabled={!ready || !target.success || step.status === "checking"} onClick={() => void wake()}>
          {verb}
        </Button>}
        {step.status === "waiting"
          ? <Button size="sm" variant="outline" onClick={() => watch.current?.abort()}>Stop waiting</Button>
          : <Button size="sm" variant="outline" state={step.status === "checking" ? "loading" : "idle"} loadingLabel="Checking…"
            disabled={step.status === "sending" || !target.success} onClick={() => void check()}>
            Check connection
          </Button>}
      </div>
      <p className="text-xs leading-snug text-[var(--text-secondary)]">
        {!target.success ? "Set a valid SSH host and user in Settings first."
          : !ready ? "To wake it from here, set up a home helper or Alexa, or save its MAC address, in Settings under Computers."
          : far?.length === 0 ? "Works on the PC's own network. To wake it from anywhere, set up a home helper or Alexa in Settings under Computers."
          : !far ? ""
          : `Works from any network, through ${far.join(" and ")}.${nearby ? " It also tries this network directly." : ""}`}
      </p>
      <ResultLine className="empty:hidden" state={line.state} message={line.message} />
      <ResultLine className="empty:hidden" state={problem ? "warning" : "idle"} message={problem ?? undefined} />
      {done?.status === "approval" && link.state === "approval" && link.approvalUrl && <Button size="sm" variant="outline" className="self-start" onClick={() => void window.api.openApproval(link.approvalUrl!)}>Open SSH approval</Button>}
    </div>
  );
}
