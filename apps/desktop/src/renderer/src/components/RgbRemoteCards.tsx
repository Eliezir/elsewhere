import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RGB_RELAY_PORT, rgbPcProfileKey, type RgbRelayRequest, type RgbRemoteClientRequest } from "@vmc/shared/rgb";
import { Button, TextField } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const RELAY_KEY = ["windows-rgb-relay"];
const CLIENT_KEY = ["mac-rgb-client"];

export function RgbRelayCard({ index }: { index: number }) {
  const client = useQueryClient();
  const [showCode, setShowCode] = useState(false);
  const query = useQuery({ queryKey: RELAY_KEY, queryFn: () => window.api.getRgbRelayStatus(), refetchInterval: 3_000 });
  const update = useMutation({
    mutationFn: (action: RgbRelayRequest) => window.api.controlRgbRelay(action),
    onSuccess: (result) => client.setQueryData(RELAY_KEY, result),
  });
  const relay = query.data;
  return (
    <Tile className="col-span-6" index={index} title="Private RGB control" action={<Pill>{relay?.running ? "Listening locally" : "Off"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Lets your Mac turn these lights off and on in Work Mode, through its SSH connection to WSL or a private Tailscale Serve address for loopback port {RGB_RELAY_PORT}. Never use Funnel or a public port.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={update.isPending} onClick={() => update.mutate(relay?.running ? "stop" : "start")}>
          {relay?.running ? "Revoke pairing" : "Allow pairing"}
        </Button>
        {relay?.running && <Button aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>{showCode ? "Hide pairing code" : "Show pairing code"}</Button>}
      </div>
      {relay?.running && showCode && <p className="mt-2 break-all font-mono text-xs select-all">{relay.code}</p>}
      <p className="mt-3 text-xs" role="status">{query.isError || update.isError ? "Lighting pairing is unavailable." : relay?.reason}</p>
    </Tile>
  );
}

export function RgbRemoteCard({ index }: { index: number }) {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  if (hostKind(profile) !== "pc" || !profile.host.trim() || !profile.user.trim()) {
    return <Tile className="col-span-6" index={index} title="Windows PC lighting" action={<Pill>Not connected</Pill>}>
      <p className="text-xs">Select a configured Windows PC in Connection to pair its lights.</p>
    </Tile>;
  }
  const profileKey = rgbPcProfileKey(profile.id, profile.host, profile.user);
  return <SelectedRgbCard key={profileKey} index={index} profileKey={profileKey} />;
}

function SelectedRgbCard({ index, profileKey }: { index: number; profileKey: string }) {
  const client = useQueryClient();
  const queryKey = [...CLIENT_KEY, profileKey];
  const [route, setRoute] = useState<"ssh" | "tailscale">("ssh");
  const [host, setHost] = useState("");
  const [code, setCode] = useState("");
  const query = useQuery({ queryKey, queryFn: () => window.api.getRgbRemoteStatus(profileKey), refetchInterval: 5_000 });
  const update = useMutation({
    mutationFn: (input: RgbRemoteClientRequest) => window.api.controlRgbRemote(profileKey, input),
    onSuccess: (result) => {
      client.setQueryData(queryKey, result);
      if (result.connection === "connected") setCode("");
    },
  });
  const pairing = query.isFetchedAfterMount && !query.isError ? query.data : undefined;
  const connected = pairing?.connection === "connected";
  return (
    <Tile className="col-span-6" index={index} title="Windows PC lighting" action={<Pill>{connected ? "Paired" : "Not connected"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        On Windows, choose Allow pairing under Private RGB control and copy the code. Switching PC profiles or restarting Elsewhere clears the pairing.
      </p>
      {!connected && <div className="mt-3 grid gap-2">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How to reach the PC">
          <Button role="radio" aria-checked={route === "ssh"} aria-pressed={route === "ssh"} onClick={() => setRoute("ssh")}>Through SSH</Button>
          <Button role="radio" aria-checked={route === "tailscale"} aria-pressed={route === "tailscale"} onClick={() => setRoute("tailscale")}>Tailscale Serve address</Button>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{route === "ssh"
          ? "Uses this PC's SSH connection into WSL. Nothing extra is needed on Windows."
          : "For a private Tailscale Serve address on Windows that points at the relay."}</p>
        {route === "tailscale" && <TextField label="PC Tailscale address" placeholder="pc.example.ts.net" value={host} onChange={(value) => setHost(value)} />}
        <TextField label="Windows pairing code" type="password" autoComplete="off" value={code} onChange={(value) => setCode(value)} />
        {pairing?.canReconnect && <div className="flex flex-wrap gap-2">
          <Button disabled={update.isPending} onClick={() => update.mutate({ type: "reconnect" })}>Reconnect to paired PC</Button>
          <Button disabled={update.isPending} onClick={() => update.mutate({ type: "disconnect" })}>Forget pairing</Button>
        </div>}
        <Button disabled={update.isPending || code.trim() === "" || (route === "tailscale" && host.trim() === "")}
          onClick={() => update.mutate(route === "ssh" ? { type: "connect-ssh", code: code.trim() } : { type: "connect", host: host.trim(), code: code.trim() })}>Connect</Button>
      </div>}
      {connected && <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={update.isPending} onClick={() => update.mutate({ type: "off" })}>Lights Off</Button>
        <Button disabled={update.isPending} onClick={() => update.mutate({ type: "restore" })}>Restore</Button>
        <Button disabled={update.isPending} onClick={() => update.mutate({ type: "disconnect" })}>Disconnect</Button>
      </div>}
      <p className="mt-3 text-xs" role="status">{query.isError || update.isError ? "Remote lighting is unavailable." : pairing?.reason}</p>
    </Tile>
  );
}
