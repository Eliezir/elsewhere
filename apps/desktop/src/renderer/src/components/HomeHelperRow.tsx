import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MacAddressSchema, type HelperControl, type HelperStatus } from "@vmc/shared";
import { HousePlug } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/controls";
import { ExpandableRow, StatusBadge, useBackgroundAction } from "@/components/ExpandableRow";
import { MacField } from "@/components/MacField";
import { ResultLine } from "@/components/ui/ResultLine";
import { activeOf, editActive, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const KEY = ["home-helper"];
const CODE_SECONDS = 120;

/** Settings row: this computer wakes the PC for the phone and the other computers. */
export function HomeHelperRow() {
  const { data } = useQuery({ queryKey: KEY, queryFn: () => window.api.getHelperStatus(), refetchInterval: 10_000, retry: false });
  const name = data?.name || "your PC";
  return (
    <ExpandableRow
      icon={<HousePlug />}
      title="Home helper"
      description={!data ? "Checking…" : data.state === "on" ? `On. This computer wakes ${name} for your phone and your other computers.` : data.state === "waiting" ? `On, but nothing can reach it yet.` : "For a computer that stays on at home. It wakes your PC when you're away."}
      actionLabel="View helper"
      control={data && data.state !== "off" ? <StatusBadge tone={data.state === "on" ? "positive" : "warning"}>{data.state === "on" ? "On" : "Waiting"}</StatusBadge> : undefined}
    >
      {data ? <HelperPanel status={data} /> : <p className="text-xs text-[var(--text-secondary)]">Checking…</p>}
    </ExpandableRow>
  );
}

function HelperPanel({ status }: { status: HelperStatus }) {
  const [settings, update] = useSettings();
  const profile = activeOf(settings);
  const isPc = hostKind(profile) === "pc";
  const client = useQueryClient();
  const [typed, setTyped] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const mac = (typed ?? status.mac ?? (isPc ? profile.mac : "")).trim();
  const valid = MacAddressSchema.safeParse(mac).success;
  const on = status.state !== "off";

  const send = async (input: HelperControl) => {
    const { code: picture, ...next } = await window.api.controlHelper(input);
    client.setQueryData(KEY, next);
    // The code stays in this panel only.
    setCode(picture ?? null);
    return next;
  };
  const failed = (next: HelperStatus) => (next.problem ? { state: next.state === "off" ? "error" as const : "warning" as const, message: next.problem } : undefined);
  const options = { toastTitle: "Home helper" };
  const turnOn = useBackgroundAction(async () => {
    const next = await send({ action: "on", mac, name: isPc ? profile.name.trim() : "" });
    if (next.state === "off" || next.mac !== mac) return next;
    setTyped(null);
    // It only helps while Elsewhere runs, also after this computer restarts.
    update({ ...(isPc && !profile.mac.trim() ? editActive(settings, { mac }) : {}), startAtLogin: true, runInBackground: true, showInMenuBar: true });
    return next;
  }, { ...options, loadingMessage: "Turning on…", resolve: (next) => failed(next) ?? "On. Show the code to your phone, or copy the link for another computer." });
  const turnOff = useBackgroundAction(() => send({ action: "off" }), { ...options, resolve: () => "Off. Nothing can ask this computer to wake the PC." });
  const show = useBackgroundAction(() => send({ action: "code" }), { ...options, resolve: failed });
  const copy = useBackgroundAction(() => send({ action: "copy" }), { ...options, resolve: (next) => failed(next) ?? "Copied. Paste it in Elsewhere on the other device. Anyone with this link can wake the PC over your Tailscale network." });
  const renew = useBackgroundAction(() => send({ action: "new-code" }), { ...options, resolve: (next) => failed(next) ?? "Here is the new code. Set up your phone and your other computers again." });
  const all = [turnOn, turnOff, show, copy, renew];
  const busy = all.some((action) => action.busy);
  const last = all.find((action) => action.state !== "idle");
  const run = (action: { run: () => Promise<unknown> }) => {
    all.forEach((other) => other.reset());
    setCode(null);
    void action.run();
  };

  useEffect(() => {
    if (code === null) return;
    const timer = window.setTimeout(() => setCode(null), CODE_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [code]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        {on ? "Your phone and your other computers ask this one over Tailscale, and it wakes the PC on your home network. They can't do anything else here."
          : "A sleeping PC only hears its own network. This computer can wake it for your phone and your other computers, so you don't need Alexa. Use a computer that stays on at home, not the PC itself."}
      </p>
      {code && (
        <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] p-4">
          <img src={code} alt="Home helper code" width={176} height={176} className="rounded-lg" />
          <div className="min-w-0 flex-1 basis-52 text-xs leading-relaxed text-[var(--text-secondary)]">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Scan this in the Elsewhere app</p>
            <p className="mt-1">On the phone, open Settings, Wake the PC, Home helper. Anyone with this code can wake the PC over your Tailscale network. It hides after 2 minutes.</p>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => setCode(null)}>Hide code</Button>
          </div>
        </div>
      )}
      <MacField label="MAC address of the PC it wakes" value={typed ?? mac} onChange={(value) => { turnOn.reset(); setTyped(value); }} />
      <div className="flex flex-wrap gap-2">
        {(!on || (typed !== null && mac !== status.mac)) && <Button size="sm" variant="primary" state={turnOn.busy ? "loading" : "idle"} loadingLabel={on ? "Saving…" : "Turning on…"} disabled={!valid || (busy && !turnOn.busy)} onClick={() => run(turnOn)}>{on ? "Save address" : "Turn on"}</Button>}
        {status.state === "on" && !code && <Button size="sm" variant="primary" state={show.busy ? "loading" : "idle"} loadingLabel="Making the code…" disabled={busy && !show.busy} onClick={() => run(show)}>Show code</Button>}
        {status.state === "on" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(copy)}>Copy link</Button>}
        {status.state === "on" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(renew)}>New code</Button>}
        {on && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(turnOff)}>Turn off</Button>}
      </div>
      <ResultLine className="empty:hidden" state={last?.state ?? (status.problem ? "warning" : "idle")} message={last ? last.message : status.problem ?? undefined} />
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        {on ? "While it's plugged in, this computer won't go to sleep by itself. If it's a laptop, leave the lid open. Elsewhere opens when you sign in, and has to keep running."
          : "Turning it on sends the wake packet once, to try it. It also keeps this computer awake while it's plugged in, and opens Elsewhere when you sign in."}
      </p>
    </div>
  );
}
