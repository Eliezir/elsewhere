import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MacHomePresence, RgbAction, RgbAwayRequest, RgbPickTarget, RgbResult } from "@vmc/shared/rgb";
import { Button, TextField, ToggleRow } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-rgb"];
const FILES: Array<[RgbPickTarget, string]> = [
  ["executable", "OpenRGB application"], ["off", "Lights off profile"], ["restore", "Restore profile"],
];
const STATUS: Record<RgbResult["status"], string> = {
  updated: "Saved on this PC.",
  cancelled: "",
  requested: "OpenRGB finished the request. Check the lights to confirm.",
  unsupported: "This control is only available on Windows.",
  busy: "An OpenRGB action is already running.",
  "invalid-selection": "Choose OpenRGB.exe and two different .orp files from the Windows system drive. Moved or linked files must be selected again.",
  "not-configured": "Choose the application and both profiles first.",
  "command-failed": "OpenRGB did not confirm the request. Check the installation and profiles.",
};

export function RgbCard({ index }: { index: number }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getRgbStatus(), retry: false });
  const change = useMutation({
    mutationFn: (input: { pick: RgbPickTarget } | { action: RgbAction } | { clear: true }) =>
      "pick" in input ? window.api.chooseRgbFile(input.pick) : "action" in input ? window.api.applyRgb(input.action) : window.api.clearRgb(),
    onSuccess: (result) => client.setQueryData(KEY, result.state),
  });
  const config = query.data?.configured;
  const ready = config?.executable === true && config.off && config.restore;

  return (
    <Tile className="col-span-6" index={index} title="PC lighting" action={<Pill>{ready ? "Ready" : "Setup needed"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Create Lights Off and Restore profiles in OpenRGB and select them here. Elsewhere only asks OpenRGB to load them, and never modifies the files.
      </p>
      <div className="mt-3 space-y-2">
        {FILES.map(([kind, name]) => (
          <div key={kind} className="flex items-center justify-between gap-3 text-xs">
            <span>{name}{config?.[kind] ? " · selected" : ""}</span>
            <Button disabled={change.isPending} onClick={() => change.mutate({ pick: kind })} aria-label={`Choose ${name}`}>
              {config?.[kind] ? "Change" : "Choose"}
            </Button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "off" })}>Lights Off</Button>
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "restore" })}>Restore</Button>
        <Button disabled={change.isPending} onClick={() => change.mutate({ clear: true })}>Clear setup</Button>
      </div>
      <p className="mt-3 text-xs" role="status">
        {change.isPending ? "Working…" : query.isError || change.isError ? "Lighting controls are unavailable." : change.data ? STATUS[change.data.status] : ""}
      </p>
      <AwayLights ready={Boolean(ready)} />
    </Tile>
  );
}

const AWAY_KEY = ["local-pc-rgb-away"];
const HOME_LABELS: Record<MacHomePresence, string> = { home: "Mac is home", away: "Mac is away", unknown: "Checking" };

function seenText(minutes: number | null, home: MacHomePresence): string {
  if (home === "home") return "Your Mac answered on the home network in the last few minutes.";
  if (minutes === null) return "Your Mac hasn't answered on the home network since Elsewhere started.";
  return minutes === 0 ? "Your Mac last answered less than a minute ago." : `Your Mac last answered ${minutes} min ago.`;
}

function AwayLights({ ready }: { ready: boolean }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const query = useQuery({ queryKey: AWAY_KEY, queryFn: () => window.api.getRgbAwayStatus(), refetchInterval: 10_000, retry: false });
  const change = useMutation({
    mutationFn: (input: RgbAwayRequest) => window.api.controlRgbAway(input),
    onSuccess: (result) => { client.setQueryData(AWAY_KEY, result); setDraft(null); },
  });
  const state = query.data;
  if (!state?.supported) return null;
  const name = draft ?? state.macName;
  const dirty = name.trim() !== state.macName;
  return (
    <section className="mt-4 space-y-2 border-t border-[var(--line)] pt-3" aria-label="Lights off when away">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold">When you leave home</p>
        {state.macName && <Pill>{HOME_LABELS[state.home]}</Pill>}
      </div>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Elsewhere watches for your Mac on the home network. When it's gone for five minutes and nobody has used this PC for ten, the lights go off. Game Mode keeps them on.
      </p>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label="Your Mac's local name" placeholder="Your-MacBook-Air.local" value={name} spellCheck={false} autoComplete="off"
            onChange={(value) => setDraft(value)} />
        </div>
        <Button disabled={!dirty || change.isPending} onClick={() => change.mutate({ type: "set-mac", name: name.trim() })}>Save</Button>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">On the Mac: System Settings &gt; General &gt; Sharing, under Local hostname.</p>
      <ToggleRow label="Turn lights off when I'm away" checked={state.enabled} disabled={change.isPending || (!state.enabled && (!ready || !state.macName))}
        hint={!ready ? "Choose OpenRGB and both profiles above first." : !state.macName ? "Save your Mac's name first." : "Keep Elsewhere running on this PC: turn on Start at login in Appearance."}
        onChange={(on) => change.mutate({ type: on ? "enable" : "disable" })} />
      <div className="space-y-1 text-xs" role="status" aria-live="polite">
        {state.macName && <p className="text-[var(--text-secondary)]">{seenText(state.lastSeenMinutes, state.home)}</p>}
        <p>{query.isError || change.isError ? "Couldn't load the away setting." : state.reason}</p>
      </div>
      {state.manualOverride && <Button disabled={change.isPending} onClick={() => change.mutate({ type: "release" })}>Resume automatic lights</Button>}
    </section>
  );
}
