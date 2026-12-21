import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MacHomePresence, RgbAction, RgbAwayRequest, RgbResult, RgbServerState } from "@vmc/shared/rgb";
import { Button, SelectField, TextField, ToggleRow } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-rgb"];
const ROLES: Array<[RgbAction, string]> = [["off", "Lights off profile"], ["restore", "Restore profile"]];
const STATUS: Record<RgbResult["status"], string> = {
  updated: "Saved on this PC.",
  cancelled: "",
  requested: "OpenRGB loaded the profile. Check the lights to confirm.",
  unsupported: "This control is only available on Windows.",
  busy: "An OpenRGB action is already running.",
  "invalid-selection": "Pick two different profiles that are saved in OpenRGB. A renamed or deleted profile must be picked again.",
  "not-configured": "Pick both profiles first.",
  "server-unavailable": "OpenRGB didn't answer. Make sure it's running with its SDK server on.",
};
const SERVER: Record<RgbServerState, string> = {
  unknown: "Checking OpenRGB…",
  ready: "",
  unreachable: "OpenRGB isn't answering on this PC. Start OpenRGB and turn on its SDK server (the OpenRGB service does this by default).",
  unsupported: "This OpenRGB version is too old to load profiles for other apps. Update OpenRGB.",
};

export function RgbCard({ index }: { index: number }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getRgbStatus(), retry: false });
  const change = useMutation({
    mutationFn: (input: { role: RgbAction; name: string } | { action: RgbAction } | { clear: true }) =>
      "role" in input ? window.api.chooseRgbProfile(input.role, input.name) : "action" in input ? window.api.applyRgb(input.action) : window.api.clearRgb(),
    onSuccess: (result) => client.setQueryData(KEY, result.state),
  });
  const state = query.data;
  const ready = state?.configured === true;
  const serverNote = state ? SERVER[state.server] : "";

  return (
    <Tile className="col-span-6" index={index} title="PC lighting" action={<Pill>{ready ? "Ready" : "Setup needed"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Save a Lights Off profile and your normal profile in OpenRGB, then pick them here. Elsewhere asks OpenRGB on this PC to load them, and never changes the profiles.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {ROLES.map(([role, label]) => {
          const current = state?.selected[role] ?? "";
          const names = state?.profiles ?? [];
          return (
            <SelectField key={role} label={label} value={current} disabled={change.isPending || state?.server !== "ready"}
              onChange={(event) => { if (event.target.value) change.mutate({ role, name: event.target.value }); }}>
              <option value="" disabled>{names.length ? "Pick a profile" : "No profiles found"}</option>
              {current && !names.includes(current) && <option value={current}>{current} (not found)</option>}
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </SelectField>
          );
        })}
      </div>
      {serverNote && <p className="mt-2 text-xs text-[var(--text-secondary)]">{serverNote}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "off" })}>Lights Off</Button>
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "restore" })}>Restore</Button>
        <Button disabled={change.isPending || query.isFetching} onClick={() => void query.refetch()}>Refresh profiles</Button>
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
        hint={!ready ? "Pick both profiles above first." : !state.macName ? "Save your Mac's name first." : "Keep Elsewhere running on this PC: turn on Start at login in Appearance."}
        onChange={(on) => change.mutate({ type: on ? "enable" : "disable" })} />
      <div className="space-y-1 text-xs" role="status" aria-live="polite">
        {state.macName && <p className="text-[var(--text-secondary)]">{seenText(state.lastSeenMinutes, state.home)}</p>}
        <p>{query.isError || change.isError ? "Couldn't load the away setting." : state.reason}</p>
      </div>
      {state.manualOverride && <Button disabled={change.isPending} onClick={() => change.mutate({ type: "release" })}>Resume automatic lights</Button>}
    </section>
  );
}
