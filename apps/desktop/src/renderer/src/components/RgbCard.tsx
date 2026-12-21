import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MacHomePresence, RgbAction, RgbAwayRequest, RgbAwayStatus, RgbResult, RgbServerState, RgbStatus } from "@vmc/shared/rgb";
import { Rainbow } from "lucide-react";
import { Button, FIELD, SwitchControl, TextField } from "@/components/controls";
import { ExpandableRow, PanelHeading, StatusBadge, useBackgroundAction, type BadgeTone } from "@/components/ExpandableRow";
import { Pill, Tile } from "@/components/Tile";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar, SkeletonGroup, SkeletonRow } from "@/components/ui/Skeleton";
import type { ActionOutcome } from "@/lib/useAction";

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
const SERVER_BADGE: Record<RgbServerState, [BadgeTone, string]> = {
  unknown: ["neutral", "Checking"],
  ready: ["positive", "Connected"],
  unreachable: ["warning", "Not answering"],
  unsupported: ["warning", "Update needed"],
};
const UNAVAILABLE = "Lighting controls are unavailable.";

function useRgbStatus() {
  return useQuery({ queryKey: KEY, queryFn: () => window.api.getRgbStatus(), retry: false });
}

function rgbOutcome(result: RgbResult, success?: string): ActionOutcome | string | undefined {
  if (result.status === "cancelled") return undefined;
  if (result.status === "updated") return success ?? STATUS.updated;
  if (result.status === "requested") return success ?? STATUS.requested;
  return { state: "error", message: STATUS[result.status] };
}

/** The lighting card on Home (Overview). Same controls as the Settings row. */
export function RgbCard({ index }: { index: number }) {
  const query = useRgbStatus();
  return (
    <Tile className="col-span-6" index={index} title="PC lighting" action={<Pill>{query.data?.configured ? "Ready" : "Setup needed"}</Pill>}>
      <RgbPanel />
    </Tile>
  );
}

/** Settings row: local OpenRGB lighting on this Windows PC, expanding to the profile controls. */
export function RgbRow() {
  const query = useRgbStatus();
  const state = query.data;
  const description = query.isError ? (
    UNAVAILABLE
  ) : !state ? (
    <SkeletonBar width={240} height={9} className="mt-1" />
  ) : state.server === "unreachable" ? (
    "OpenRGB isn't answering on this PC."
  ) : state.server === "unsupported" ? (
    "Update OpenRGB to load profiles from Elsewhere."
  ) : state.configured ? (
    `OpenRGB ready. Lights off: ${state.selected.off ?? "–"} · Restore: ${state.selected.restore ?? "–"}`
  ) : (
    "Pick two OpenRGB profiles to control the lights."
  );
  return (
    <ExpandableRow icon={<Rainbow />} title="Lighting" description={description} actionLabel="View profiles">
      <RgbPanel />
    </ExpandableRow>
  );
}

type RgbKey = "choose" | "off" | "restore" | "refresh" | "clear";

function RgbPanel() {
  const client = useQueryClient();
  const query = useRgbStatus();
  const [last, setLast] = useState<RgbKey>("choose");
  const state = query.data;
  const ready = state?.configured === true;
  const serverNote = state ? SERVER[state.server] : "";

  const send = async (request: Promise<RgbResult>) => {
    const result = await request;
    client.setQueryData(KEY, result.state);
    return result;
  };
  const common = { toastTitle: "Lighting", reject: () => UNAVAILABLE };
  const choose = useBackgroundAction((role: RgbAction, name: string) => send(window.api.chooseRgbProfile(role, name)), {
    ...common,
    loadingMessage: "Saving the profile choice…",
    resolve: (result: RgbResult) => rgbOutcome(result),
  });
  const off = useBackgroundAction(() => send(window.api.applyRgb("off")), {
    ...common,
    loadingMessage: "Asking OpenRGB to turn the lights off…",
    resolve: (result: RgbResult) => rgbOutcome(result, result.state.selected.off ? `OpenRGB loaded "${result.state.selected.off}". Check the lights to confirm.` : undefined),
  });
  const restore = useBackgroundAction(() => send(window.api.applyRgb("restore")), {
    ...common,
    loadingMessage: "Asking OpenRGB to restore the lights…",
    resolve: (result: RgbResult) =>
      rgbOutcome(result, result.state.selected.restore ? `OpenRGB loaded "${result.state.selected.restore}". Check the lights to confirm.` : undefined),
  });
  const clear = useBackgroundAction(() => send(window.api.clearRgb()), {
    ...common,
    resolve: (result: RgbResult) => rgbOutcome(result, "Profile choices cleared on this PC."),
  });
  const refresh = useBackgroundAction(
    async () => {
      const result = await query.refetch();
      if (result.isError) throw result.error;
      return result.data as RgbStatus;
    },
    {
      ...common,
      loadingMessage: "Reading profiles from OpenRGB…",
      resolve: (status: RgbStatus) =>
        status.server === "ready"
          ? `${status.profiles.length} ${status.profiles.length === 1 ? "profile" : "profiles"} found in OpenRGB.`
          : { state: "warning", message: SERVER[status.server] || UNAVAILABLE },
    },
  );
  const actions = { choose, off, restore, refresh, clear };
  const busy = Object.values(actions).some((action) => action.busy);
  const shown = actions[last];

  if (query.isPending) {
    return (
      <SkeletonGroup label="Loading lighting…">
        <SkeletonRow icon={false} lines={2} control="button" />
        <SkeletonRow icon={false} lines={1} control="none" />
        <SkeletonRow icon={false} lines={1} control="none" />
      </SkeletonGroup>
    );
  }

  const [badgeTone, badgeLabel] = state ? SERVER_BADGE[state.server] : (["warning", "Unavailable"] as const);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Save a Lights Off profile and your normal profile in OpenRGB, then pick them here. Elsewhere asks OpenRGB on this PC to load them, and never changes the profiles.
      </p>
      <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--hairline)] px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            OpenRGB <StatusBadge tone={badgeTone}>{badgeLabel}</StatusBadge>
          </div>
          <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {query.isError
              ? UNAVAILABLE
              : state?.server === "ready"
                ? `Responding on this PC. ${state.profiles.length} ${state.profiles.length === 1 ? "profile" : "profiles"} saved in OpenRGB.`
                : serverNote}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          state={refresh.buttonState}
          loadingLabel="Refreshing…"
          successLabel="Refreshed"
          disabled={busy && !refresh.busy}
          onClick={() => { setLast("refresh"); void refresh.run(); }}
        >
          Refresh profiles
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        {ROLES.map(([role, label]) => (
          <ProfileSelect
            key={role}
            label={label}
            value={state?.selected[role] ?? ""}
            names={state?.profiles ?? []}
            disabled={busy || state?.server !== "ready"}
            onChange={(name) => { setLast("choose"); void choose.run(role, name); }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" state={off.buttonState} loadingLabel="Turning off…" successLabel="Lights off" disabled={!ready || (busy && !off.busy)} onClick={() => { setLast("off"); void off.run(); }}>
          Lights Off
        </Button>
        <Button size="sm" variant="outline" state={restore.buttonState} loadingLabel="Restoring…" successLabel="Restored" disabled={!ready || (busy && !restore.busy)} onClick={() => { setLast("restore"); void restore.run(); }}>
          Restore
        </Button>
        <Button size="sm" variant="ghost" state={clear.buttonState} loadingLabel="Clearing…" successLabel="Cleared" disabled={busy && !clear.busy} onClick={() => { setLast("clear"); void clear.run(); }}>
          Clear setup
        </Button>
      </div>
      <ResultLine state={shown.state} message={shown.message} variant="filled" />
      <AwayLights ready={ready} />
    </div>
  );
}

function ProfileSelect({ label, value, names, disabled, onChange }: { label: string; value: string; names: string[]; disabled: boolean; onChange: (name: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-[12px] border border-[var(--hairline)] px-3 py-2.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <span className="relative block w-full max-w-[280px] min-w-[180px] flex-1 sm:flex-none">
        <select id={id} value={value} disabled={disabled} onChange={(event) => { if (event.target.value) onChange(event.target.value); }} className={`${FIELD} cursor-default appearance-none py-2 pr-9 disabled:opacity-60`}>
          <option value="" disabled>{names.length ? "Pick a profile" : "No profiles found"}</option>
          {value && !names.includes(value) && <option value={value}>{value} (not found)</option>}
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]">⌄</span>
      </span>
    </div>
  );
}

const AWAY_KEY = ["local-pc-rgb-away"];
const HOME_LABELS: Record<MacHomePresence, string> = { home: "Mac is home", away: "Mac is away", unknown: "Checking" };
const HOME_TONE: Record<MacHomePresence, BadgeTone> = { home: "positive", away: "warning", unknown: "neutral" };

function seenText(minutes: number | null, home: MacHomePresence): string {
  if (home === "home") return "Your Mac answered on the home network in the last few minutes.";
  if (minutes === null) return "Your Mac hasn't answered on the home network since Elsewhere started.";
  return minutes === 0 ? "Your Mac last answered less than a minute ago." : `Your Mac last answered ${minutes} min ago.`;
}

function AwayLights({ ready }: { ready: boolean }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const query = useQuery({ queryKey: AWAY_KEY, queryFn: () => window.api.getRgbAwayStatus(), refetchInterval: 10_000, retry: false });
  const send = async (input: RgbAwayRequest) => {
    const result = await window.api.controlRgbAway(input);
    client.setQueryData(AWAY_KEY, result);
    return result;
  };
  const failed = "Couldn't change the away setting.";
  const save = useBackgroundAction(
    async (name: string) => {
      const result = await send({ type: "set-mac", name });
      setDraft(null);
      return result;
    },
    { toastTitle: "Lights when away", reject: () => failed, resolve: (result: RgbAwayStatus) => (result.macName ? `Saved. Watching for ${result.macName}.` : "Saved.") },
  );
  const toggle = useBackgroundAction((on: boolean) => send({ type: on ? "enable" : "disable" }), {
    toastTitle: "Lights when away",
    reject: () => failed,
    resolve: (result: RgbAwayStatus) => (result.enabled ? "On. The lights go off when you leave." : "Off. The lights stay as they are."),
  });
  const release = useBackgroundAction(() => send({ type: "release" }), {
    toastTitle: "Lights when away",
    reject: () => failed,
    successMessage: "Automatic lights resumed.",
  });
  const state = query.data;
  if (!state?.supported) return null;
  const busy = save.busy || toggle.busy || release.busy;
  const name = draft ?? state.macName;
  const dirty = name.trim() !== state.macName;
  const toggleLabel = "Turn lights off when I'm away";
  return (
    <section className="mt-1 flex flex-col gap-2.5 border-t border-[var(--hairline)] pt-3.5" aria-label="Lights off when away">
      <PanelHeading action={state.macName ? <StatusBadge tone={HOME_TONE[state.home]}>{HOME_LABELS[state.home]}</StatusBadge> : undefined}>When you leave home</PanelHeading>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Elsewhere watches for your Mac on the home network. When it's gone for five minutes and nobody has used this PC for ten, the lights go off. Game Mode keeps them on.
      </p>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label="Your Mac's local name" placeholder="Your-MacBook-Air.local" value={name} spellCheck={false} autoComplete="off" onChange={(value) => setDraft(value)} />
        </div>
        <Button variant="outline" state={save.buttonState} loadingLabel="Saving…" successLabel="Saved" disabled={!dirty && !save.busy} onClick={() => void save.run(name.trim())}>
          Save
        </Button>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">On the Mac: System Settings &gt; General &gt; Sharing, under Local hostname.</p>
      <ResultLine state={save.state} message={save.message} />
      <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[var(--hairline)] px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-sm font-semibold">{toggleLabel}</div>
          <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {!ready ? "Pick both profiles above first." : !state.macName ? "Save your Mac's name first." : "Keep Elsewhere running on this PC: turn on Start at login in Appearance."}
          </div>
        </div>
        <SwitchControl label={toggleLabel} checked={state.enabled} disabled={busy || (!state.enabled && (!ready || !state.macName))} onChange={(on) => void toggle.run(on)} />
      </div>
      <ResultLine state={toggle.state} message={toggle.message} />
      <div className="space-y-1 text-xs" role="status" aria-live="polite">
        {state.macName && <p className="text-[var(--text-secondary)]">{seenText(state.lastSeenMinutes, state.home)}</p>}
        <p>{query.isError ? "Couldn't load the away setting." : state.reason}</p>
      </div>
      {state.manualOverride && (
        <Button size="sm" variant="outline" className="self-start" state={release.buttonState} loadingLabel="Resuming…" successLabel="Resumed" disabled={busy && !release.busy} onClick={() => void release.run()}>
          Resume automatic lights
        </Button>
      )}
      <ResultLine state={release.state} message={release.message} />
    </section>
  );
}
