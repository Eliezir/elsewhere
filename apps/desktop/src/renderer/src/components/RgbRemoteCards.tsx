import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RGB_RELAY_PORT,
  rgbPcProfileKey,
  type RgbRelayRequest,
  type RgbRelayStatus,
  type RgbRemoteClientRequest,
  type RgbRemoteClientStatus,
} from "@vmc/shared/rgb";
import { Rainbow, RadioTower } from "lucide-react";
import { Button, Segmented, TextField } from "@/components/controls";
import { ExpandableRow, StatusBadge, useBackgroundAction } from "@/components/ExpandableRow";
import { Pill, Tile } from "@/components/Tile";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { activeOf, hostKind } from "@/lib/hosts";
import type { ActionOutcome } from "@/lib/useAction";
import { useSettings } from "@/lib/settings";

const RELAY_KEY = ["windows-rgb-relay"];
const CLIENT_KEY = ["mac-rgb-client"];

// ---------------------------------------------------------------------------------------------
// Windows: the relay that lets the Mac pair.

function useRelay() {
  return useQuery({ queryKey: RELAY_KEY, queryFn: () => window.api.getRgbRelayStatus(), refetchInterval: 3_000 });
}

/** Settings row (Windows): the private relay that lets the Mac pair with these lights. */
export function RgbRelayRow() {
  const query = useRelay();
  const relay = query.data;
  const description = query.isError ? (
    "Lighting pairing is unavailable."
  ) : !relay ? (
    <SkeletonBar width={220} height={9} className="mt-1" />
  ) : relay.running ? (
    `Pairing allowed. Listening locally on port ${RGB_RELAY_PORT}.`
  ) : (
    "Off. Your Mac can't control these lights."
  );
  return (
    <ExpandableRow
      icon={<RadioTower />}
      title="Private RGB control"
      description={description}
      actionLabel="View pairing"
      control={relay?.running ? <StatusBadge tone="positive">Listening</StatusBadge> : undefined}
    >
      <RgbRelayPanel />
    </ExpandableRow>
  );
}

function RgbRelayPanel() {
  const client = useQueryClient();
  const [showCode, setShowCode] = useState(false);
  const query = useRelay();
  const relay = query.data;
  const toggle = useBackgroundAction(
    async (action: RgbRelayRequest) => {
      const result = await window.api.controlRgbRelay(action);
      client.setQueryData(RELAY_KEY, result);
      return { result, action };
    },
    {
      toastTitle: "Private RGB control",
      reject: () => "Lighting pairing is unavailable.",
      resolve: ({ result, action }: { result: RgbRelayStatus; action: RgbRelayRequest }) =>
        action === "start"
          ? result.running
            ? "Pairing allowed. Show the code and enter it on your Mac."
            : { state: "error", message: result.reason || "Pairing didn't start." }
          : result.running
            ? { state: "error", message: result.reason || "Pairing is still allowed." }
            : "Pairing revoked. Your Mac can't control these lights now.",
    },
  );
  const running = relay?.running === true;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Lets your Mac turn these lights off and on in Work Mode, through its SSH connection to WSL or a private Tailscale Serve address for loopback port {RGB_RELAY_PORT}. Never use Funnel or a public port.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={running ? "danger" : "primary"}
          state={toggle.buttonState}
          loadingLabel={running ? "Revoking…" : "Allowing…"}
          successLabel={running ? "Allowed" : "Revoked"}
          disabled={!relay}
          onClick={() => void toggle.run(running ? "stop" : "start")}
        >
          {running ? "Revoke pairing" : "Allow pairing"}
        </Button>
        {running && (
          <Button size="sm" variant="outline" aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>
            {showCode ? "Hide pairing code" : "Show pairing code"}
          </Button>
        )}
      </div>
      {running && showCode && (
        <p className="break-all rounded-[10px] bg-[var(--inset)] px-3 py-2 font-mono text-sm tracking-wider select-all">{relay?.code}</p>
      )}
      <ResultLine state={toggle.state} message={toggle.message} />
      <p className="text-xs text-[var(--text-secondary)]" role="status">
        {query.isError ? "Lighting pairing is unavailable." : relay?.reason}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Mac: pairing with the selected Windows PC and sending lights off / restore.

function useSelectedPc() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const configured = hostKind(profile) === "pc" && Boolean(profile.host.trim()) && Boolean(profile.user.trim());
  return { profile, profileKey: configured ? rgbPcProfileKey(profile.id, profile.host, profile.user) : null };
}

const NOT_CONFIGURED = "Select a configured Windows PC in Connection to pair its lights.";

/** The lighting card on Home (Overview), Mac side. Same controls as the Settings row. */
export function RgbRemoteCard({ index }: { index: number }) {
  const { profileKey } = useSelectedPc();
  if (!profileKey) {
    return (
      <Tile className="col-span-6" index={index} title="Windows PC lighting" action={<Pill>Not connected</Pill>}>
        <p className="text-xs">{NOT_CONFIGURED}</p>
      </Tile>
    );
  }
  return <SelectedRgbCard key={profileKey} index={index} profileKey={profileKey} />;
}

function useRemoteStatus(profileKey: string) {
  const query = useQuery({ queryKey: [...CLIENT_KEY, profileKey], queryFn: () => window.api.getRgbRemoteStatus(profileKey), refetchInterval: 5_000 });
  const pairing = query.isFetchedAfterMount && !query.isError ? query.data : undefined;
  return { query, pairing, connected: pairing?.connection === "connected" };
}

function SelectedRgbCard({ index, profileKey }: { index: number; profileKey: string }) {
  const { connected } = useRemoteStatus(profileKey);
  return (
    <Tile className="col-span-6" index={index} title="Windows PC lighting" action={<Pill>{connected ? "Paired" : "Not connected"}</Pill>}>
      <RemotePanel profileKey={profileKey} />
    </Tile>
  );
}

/** Settings row (Mac): lighting on the selected Windows PC, expanding to pairing and controls. */
export function RgbRemoteRow() {
  const { profile, profileKey } = useSelectedPc();
  if (!profileKey) {
    return (
      <ExpandableRow icon={<Rainbow />} title="Lighting" description="Not connected. Controls OpenRGB lighting on your Windows PC." actionLabel="View lighting">
        <p className="text-xs text-[var(--text-secondary)]">{NOT_CONFIGURED}</p>
      </ExpandableRow>
    );
  }
  return <SelectedRgbRow key={profileKey} profileKey={profileKey} name={profile.name || "the PC"} />;
}

function SelectedRgbRow({ profileKey, name }: { profileKey: string; name: string }) {
  const { query, pairing, connected } = useRemoteStatus(profileKey);
  const description: ReactNode = query.isError ? (
    "Remote lighting is unavailable."
  ) : !pairing ? (
    <SkeletonBar width={220} height={9} className="mt-1" />
  ) : connected ? (
    `Paired with ${name}. Lights off and restore load its OpenRGB profiles.`
  ) : (
    `Not paired. Pair with ${name} to control its OpenRGB lighting.`
  );
  return (
    <ExpandableRow
      icon={<Rainbow />}
      title="Lighting"
      description={description}
      actionLabel="View lighting"
      control={connected ? <StatusBadge tone="positive">Paired</StatusBadge> : undefined}
    >
      <RemotePanel profileKey={profileKey} />
    </ExpandableRow>
  );
}

type RemoteKey = "connect" | "reconnect" | "forget" | "off" | "restore" | "disconnect";

const UNAVAILABLE = "Remote lighting is unavailable.";

function pairOutcome(result: RgbRemoteClientStatus): ActionOutcome {
  return result.connection === "connected" ? { state: "success", message: result.reason } : { state: "error", message: result.reason };
}

function lightsOutcome(result: RgbRemoteClientStatus): ActionOutcome {
  if (result.connection !== "connected") return { state: "error", message: result.reason };
  // The client says "Windows held the request…" when the PC refused it (for example in Game Mode).
  return /held/i.test(result.reason) ? { state: "warning", message: result.reason } : { state: "success", message: result.reason };
}

function RemotePanel({ profileKey }: { profileKey: string }) {
  const client = useQueryClient();
  const queryKey = [...CLIENT_KEY, profileKey];
  const { query, pairing, connected } = useRemoteStatus(profileKey);
  const [route, setRoute] = useState<"ssh" | "tailscale">("ssh");
  const [host, setHost] = useState("");
  const [code, setCode] = useState("");
  const [last, setLast] = useState<RemoteKey>("connect");

  const send = async (input: RgbRemoteClientRequest) => {
    const result = await window.api.controlRgbRemote(profileKey, input);
    client.setQueryData(queryKey, result);
    if (result.connection === "connected") setCode("");
    return result;
  };
  const common = { toastTitle: "Lighting", reject: () => UNAVAILABLE };
  const connect = useBackgroundAction(send, { ...common, loadingMessage: "Pairing with Windows…", resolve: pairOutcome });
  const reconnect = useBackgroundAction(() => send({ type: "reconnect" }), { ...common, loadingMessage: "Reconnecting…", resolve: pairOutcome });
  const forget = useBackgroundAction(() => send({ type: "disconnect" }), { ...common, resolve: (result: RgbRemoteClientStatus) => result.reason || "Pairing forgotten." });
  const off = useBackgroundAction(() => send({ type: "off" }), { ...common, loadingMessage: "Asking the PC to turn the lights off…", resolve: lightsOutcome });
  const restore = useBackgroundAction(() => send({ type: "restore" }), { ...common, loadingMessage: "Asking the PC to restore the lights…", resolve: lightsOutcome });
  const disconnect = useBackgroundAction(() => send({ type: "disconnect" }), { ...common, resolve: (result: RgbRemoteClientStatus) => result.reason || "Disconnected." });
  const actions = { connect, reconnect, forget, off, restore, disconnect };
  const busy = Object.values(actions).some((action) => action.busy);
  const shown = actions[last];
  const others = (self: { busy: boolean }) => busy && !self.busy;

  const canConnect = code.trim() !== "" && (route === "ssh" || host.trim() !== "");
  const submit = () => {
    setLast("connect");
    void connect.run(route === "ssh" ? { type: "connect-ssh", code: code.trim() } : { type: "connect", host: host.trim(), code: code.trim() });
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        On Windows, choose Allow pairing under Private RGB control and copy the code. Switching PC profiles or restarting Elsewhere clears the pairing.
      </p>
      {!pairing && !query.isError ? (
        <SkeletonBar width="60%" height={11} />
      ) : !connected ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (canConnect && !busy) submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--text-secondary)]">How to reach the PC</span>
            <Segmented
              id={`rgb-route-${profileKey}`}
              label="How to reach the PC"
              options={[{ value: "ssh", label: "Through SSH" }, { value: "tailscale", label: "Tailscale Serve address" }]}
              value={route}
              onChange={setRoute}
            />
            <p className="text-xs text-[var(--text-secondary)]">
              {route === "ssh" ? "Uses this PC's SSH connection into WSL. Nothing extra is needed on Windows." : "For a private Tailscale Serve address on Windows that points at the relay."}
            </p>
          </div>
          {route === "tailscale" && <TextField label="PC Tailscale address" placeholder="pc.example.ts.net" value={host} onChange={(value) => setHost(value)} />}
          <TextField label="Windows pairing code" type="password" autoComplete="off" value={code} onChange={(value) => setCode(value)} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="sm"
              variant="primary"
              state={connect.buttonState}
              loadingLabel="Connecting…"
              successLabel="Paired"
              disabled={!canConnect || others(connect)}
            >
              Connect
            </Button>
            {pairing?.canReconnect && (
              <>
                <Button size="sm" variant="outline" state={reconnect.buttonState} loadingLabel="Reconnecting…" successLabel="Reconnected" disabled={others(reconnect)} onClick={() => { setLast("reconnect"); void reconnect.run(); }}>
                  Reconnect to paired PC
                </Button>
                <Button size="sm" variant="ghost" state={forget.buttonState} loadingLabel="Forgetting…" successLabel="Forgotten" disabled={others(forget)} onClick={() => { setLast("forget"); void forget.run(); }}>
                  Forget pairing
                </Button>
              </>
            )}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" state={off.buttonState} loadingLabel="Turning off…" successLabel="Lights off" disabled={others(off)} onClick={() => { setLast("off"); void off.run(); }}>
            Lights Off
          </Button>
          <Button size="sm" variant="outline" state={restore.buttonState} loadingLabel="Restoring…" successLabel="Restored" disabled={others(restore)} onClick={() => { setLast("restore"); void restore.run(); }}>
            Restore
          </Button>
          <Button size="sm" variant="ghost" state={disconnect.buttonState} loadingLabel="Disconnecting…" successLabel="Disconnected" disabled={others(disconnect)} onClick={() => { setLast("disconnect"); void disconnect.run(); }}>
            Disconnect
          </Button>
        </div>
      )}
      <ResultLine state={shown.state} message={shown.message} variant="filled" />
      {shown.state === "idle" && (
        <p className="text-xs text-[var(--text-secondary)]" role="status">
          {query.isError ? UNAVAILABLE : pairing?.reason}
        </p>
      )}
    </div>
  );
}
