import { useLinkStatus } from "@/data/hooks";
import { VmTargetSchema, WakeInputSchema, type WakeCheckResult } from "@vmc/shared";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/controls";
import type { HostProfile } from "@/lib/settings";
import { wakeThenWaitForConnection, waitForWakeConnection } from "@/lib/wakeReconnect";

type WakeAttempt = "idle" | "sending" | "requested" | "failed";
type Check = WakeCheckResult | { status: "idle" | "checking" | "watching" };
type Props = { profile: HostProfile; primary?: boolean; showWhileIdle?: boolean };

// Remount per host, credentials, and method so results cannot follow a profile switch.
export function WakeButton(props: Props) {
  const { id, host, user, mac, wakeMethod } = props.profile;
  return <TargetWake key={JSON.stringify([id, host, user, mac, wakeMethod])} {...props} />;
}

function TargetWake({ profile, primary = false, showWhileIdle = true }: Props) {
  const link = useLinkStatus();
  const alexa = profile.wakeMethod === "alexa";
  const [attempt, setAttempt] = useState<WakeAttempt>("idle");
  const [check, setCheck] = useState<Check>({ status: "idle" });
  const busy = useRef(false);
  const watch = useRef<AbortController | null>(null);
  useEffect(() => () => {
    const running = watch.current;
    watch.current = null;
    running?.abort();
  }, []);
  const selectedTarget = VmTargetSchema.safeParse({ host: profile.host.trim(), user: profile.user.trim() });
  const packet = WakeInputSchema.safeParse({ mac: profile.mac.trim() });
  const isBusy = attempt === "sending" || check.status === "checking" || check.status === "watching";
  const note = "text-[11px] leading-snug text-[var(--text-secondary)]";

  const requestWake = async () => {
    if (busy.current || alexa || !packet.success || !selectedTarget.success || !link.canWake) return;
    const controller = new AbortController();
    const target = selectedTarget.data;
    watch.current = controller;
    busy.current = true;
    setAttempt("sending");
    setCheck({ status: "idle" });
    const result = await wakeThenWaitForConnection(
      () => window.api.wakeHost(packet.data),
      () => window.api.checkWakeConnection(target),
      controller.signal,
      () => {
        setAttempt("requested");
        setCheck({ status: "watching" });
      },
    );
    if (watch.current !== controller) return;
    watch.current = null;
    busy.current = false;
    if (result.status === "send-failed") {
      setAttempt("failed");
      return;
    }
    setCheck(result.status === "cancelled" ? { status: "idle" } : result);
  };

  const checkSsh = async () => {
    if (busy.current || !selectedTarget.success) return;
    busy.current = true;
    setCheck({ status: "checking" });
    try {
      setCheck(await window.api.checkWakeConnection(selectedTarget.data));
    } catch {
      setCheck({ status: "unconfirmed", message: "Couldn't check SSH. The PC's wake state is unknown." });
    } finally {
      busy.current = false;
    }
  };

  const waitForSsh = async () => {
    if (busy.current || !alexa || !selectedTarget.success) return;
    const controller = new AbortController();
    const target = selectedTarget.data;
    busy.current = true;
    watch.current = controller;
    setCheck({ status: "watching" });
    const result = await waitForWakeConnection(() => window.api.checkWakeConnection(target), controller.signal);
    if (watch.current !== controller) return;
    watch.current = null;
    busy.current = false;
    setCheck(result.status === "cancelled" ? { status: "idle" } : result);
  };

  if (!showWhileIdle && attempt === "idle" && check.status === "idle") return null;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {!alexa && link.canWake && <Button variant={primary ? "primary" : "ghost"} disabled={isBusy || !packet.success || !selectedTarget.success} onClick={() => void requestWake()}>
          {attempt === "sending" ? "Sending…" : "Wake on local network"}
        </Button>}
        {check.status === "watching"
          ? <Button onClick={() => watch.current?.abort()}>Cancel wait</Button>
          : alexa && <Button variant={primary ? "primary" : "ghost"} disabled={isBusy || !selectedTarget.success} onClick={() => void waitForSsh()}>
            Wait for SSH
          </Button>}
        <Button disabled={isBusy || !selectedTarget.success} onClick={() => void checkSsh()}>
          {check.status === "checking" ? "Checking SSH…" : "Check SSH"}
        </Button>
      </div>
      <p className={note}>
        {alexa
          ? "Run your existing Alexa wake routine, then check once or wait up to 1 minute for SSH. Elsewhere doesn't trigger Alexa."
          : packet.success
            ? link.canWake ? "Send a wake packet on the home network, then wait up to 1 minute for SSH." : "Local wake is available after this PC connects over SSH and goes offline."
            : "Set the PC's MAC address in Settings for local wake, or select an existing Alexa routine."}
      </p>
      {!selectedTarget.success && <p className={note}>Set a valid SSH host and user in Settings to check the connection.</p>}
      <div role="status" className={note}>
        {attempt === "requested" && check.status === "idle" && "Wake packet sent. The PC's wake state is unverified."}
        {attempt === "failed" && check.status === "idle" && "Couldn't send the local wake packet."}
        {check.status === "watching" && (attempt === "requested" ? "Wake packet sent. Waiting for SSH for this host…" : "Waiting for SSH for this host…")}
        {check.status === "confirmed" && "SSH connection confirmed for this host."}
        {check.status === "unconfirmed" && check.message}
        {check.status === "approval" && "Tailscale SSH needs approval. This isn't a confirmed SSH connection."}
      </div>
      {check.status === "approval" && link.state === "approval" && link.approvalUrl && <Button onClick={() => void window.api.openApproval(link.approvalUrl!)}>Open SSH approval</Button>}
    </div>
  );
}
