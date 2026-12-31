import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PhoneControl, PhoneServer } from "@vmc/shared";
import { Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/controls";
import { ExpandableRow, StatusBadge, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { useLinkStatus } from "@/data/hooks";
import { connectionState } from "@/lib/connection";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const CODE_SECONDS = 120;

/** Settings row: the small server in WSL that the Android app talks to, and its pairing code. */
export function PhoneRow() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const online = connectionState(profile, useLinkStatus()) === "ok";
  const target = { host: profile.host.trim(), user: profile.user.trim() };
  const name = profile.name || "the PC";
  const key = ["phone-server", target.host, target.user];
  const query = useQuery({ queryKey: key, queryFn: () => window.api.controlPhone({ target, action: "status" }), enabled: online && hostKind(profile) === "pc", retry: false });
  const server = online ? query.data : undefined;
  const description = hostKind(profile) !== "pc" ? "Works with a Windows PC." : !online ? `Connect to ${name} first.`
    : !server ? "Checking…"
    : server.state === "on" && server.outdated ? "On, from another version of Elsewhere. Update it here."
    : server.state === "on" ? `On. Paired phones can see and control ${name}.`
    : server.state === "stopped" ? "Installed, but not running. Check Tailscale in WSL."
    : server.state === "off" ? `Off. Phones can't reach ${name}.` : server.message;
  return (
    <ExpandableRow icon={<Smartphone />} title="Android app" description={description} actionLabel="View phone access" control={server?.state === "on" ? <StatusBadge tone="positive">On</StatusBadge> : undefined}>
      {server ? <PhonePanel key={key.join()} target={target} name={name} server={server} queryKey={key} /> : <p className="text-xs text-[var(--text-secondary)]">{description}</p>}
    </ExpandableRow>
  );
}

function PhonePanel({ target, name, server, queryKey }: { target: PhoneControl["target"]; name: string; server: PhoneServer; queryKey: string[] }) {
  const client = useQueryClient();
  const [code, setCode] = useState<string | null>(null);
  const send = async (action: PhoneControl["action"]) => {
    const result = await window.api.controlPhone({ target, action });
    if (result.state === "unavailable") {
      void client.invalidateQueries({ queryKey });
      throw new Error(result.message);
    }
    // The code stays in this panel only.
    client.setQueryData(queryKey, result.state === "off" ? result : { state: result.state, outdated: result.outdated });
    setCode(result.state === "on" ? result.code ?? null : null);
    return result;
  };
  const options = { toastTitle: "Android app" };
  const on = useBackgroundAction(() => send("on"), { ...options, loadingMessage: `Installing the phone server on ${name}…`, resolve: (r) => (r.state === "on" ? "On and up to date. Show the pairing code to add a phone." : { state: "error", message: "Installed, but it isn't running. Check Tailscale in WSL." }) });
  const off = useBackgroundAction(() => send("off"), { ...options, resolve: () => "Off. Phones can't reach the PC." });
  const show = useBackgroundAction(() => send("code"), options);
  const unpair = useBackgroundAction(() => send("unpair"), { ...options, resolve: () => "Every phone is unpaired." });
  const all = [on, off, show, unpair];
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

  const active = server.state === "on" || server.state === "stopped";
  const update = server.state === "on" && server.outdated;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        {active ? "Paired phones can see the PC's status and agents, put it to sleep, restart it or shut it down, switch the lights, and clear caches and dependencies in WSL. They can't delete your projects."
          : `Installs a small server in WSL on ${name}. It starts with WSL, answers only over Tailscale and only to phones you pair.`}
      </p>
      {code && (
        <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] p-4">
          <img src={code} alt="Pairing code" width={176} height={176} className="rounded-lg" />
          <div className="min-w-0 flex-1 basis-52 text-xs leading-relaxed text-[var(--text-secondary)]">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Scan this in the Elsewhere app</p>
            <p className="mt-1">Anyone with this code can control the PC over your Tailscale network. Don't share it. It hides after 2 minutes.</p>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => setCode(null)}>Hide code</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {server.state === "on" && !code && <Button size="sm" variant={update ? "outline" : "primary"} state={show.busy ? "loading" : "idle"} loadingLabel="Making the code…" disabled={busy && !show.busy} onClick={() => run(show)}>Show pairing code</Button>}
        {(server.state !== "on" || update) && <Button size="sm" variant="primary" state={on.busy ? "loading" : "idle"} loadingLabel={update ? "Updating…" : "Turning on…"} disabled={busy && !on.busy} onClick={() => run(on)}>{update ? "Update phone server" : active ? "Turn on again" : "Turn on"}</Button>}
        {server.state === "on" && <Button size="sm" variant="outline" state={unpair.busy ? "loading" : "idle"} loadingLabel="Unpairing…" disabled={busy && !unpair.busy} onClick={() => run(unpair)}>Unpair all phones</Button>}
        {active && <Button size="sm" variant="outline" state={off.busy ? "loading" : "idle"} loadingLabel="Turning off…" disabled={busy && !off.busy} onClick={() => run(off)}>Turn off</Button>}
      </div>
      <ResultLine className="empty:hidden" state={last?.state ?? "idle"} message={last?.message} />
    </div>
  );
}
