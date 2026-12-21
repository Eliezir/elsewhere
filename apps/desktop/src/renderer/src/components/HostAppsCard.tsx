import { useQueryClient } from "@tanstack/react-query";
import type { HostAppAction, HostAppResult, HostAppState, LanMouseStatus } from "@vmc/shared";
import { Mouse } from "lucide-react";
import { useState } from "react";
import { Button, SelectField, SwitchControl } from "@/components/controls";
import { ExpandableRow, StatusBadge, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { useHostAppStatus, useLanMouse } from "@/data/hooks";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const LABEL: Record<HostAppState, string> = {
  "not-installed": "Not installed",
  "not-set-up": "Needs setup",
  running: "Running",
  stopped: "Closed",
  started: "Running",
  closed: "Closed",
  failed: "Didn't respond",
};

const RUNNING: readonly HostAppState[] = ["running", "started"];

const DURATIONS = [
  { value: "0", label: "Until I turn it off" },
  { value: "15", label: "For 15 minutes" },
  { value: "30", label: "For 30 minutes" },
  { value: "60", label: "For 1 hour" },
] as const;

const ACTION_COPY: Record<Exclude<HostAppAction, "status">, { label: string; loading: string; success: string }> = {
  setup: { label: "Set up", loading: "Setting up…", success: "Set up" },
  open: { label: "Open", loading: "Opening…", success: "Opened" },
  close: { label: "Close", loading: "Closing…", success: "Closed" },
};

function minutesLeft(backAt: number | null, now: number): number | null {
  return backAt === null ? null : Math.max(1, Math.ceil((backAt - now) / 60000));
}

function useHostApps() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const target = { host: profile.host.trim(), user: profile.user.trim() };
  const status = useHostAppStatus(profile.host, profile.user);
  return { profile, target, status };
}

/** Settings row: apps on the selected host (Lan Mouse), expanding to open/close and sharing. */
export function HostAppsRow() {
  const { profile, target, status } = useHostApps();
  const share = useLanMouse();
  const name = profile.name || "the host";
  const data = status.data;
  const description = !target.host || !target.user ? (
    "Add this host's address in Connection first."
  ) : status.isPending ? (
    <SkeletonBar width={220} height={9} className="mt-1" />
  ) : !data?.reachable ? (
    `${name} isn't reachable right now.`
  ) : (
    `Lan Mouse: ${LABEL[data.state].toLowerCase()} on ${name}.${share.data?.active ? " Keyboard and mouse shared." : ""}`
  );
  return (
    <ExpandableRow icon={<Mouse />} title={`Apps on ${profile.name}`} description={description} actionLabel="View apps">
      <HostAppsPanel />
    </ExpandableRow>
  );
}

function HostAppsPanel() {
  const { profile, target, status } = useHostApps();
  const queryClient = useQueryClient();
  const data = status.data;
  const state = data?.state ?? "stopped";
  const reachable = data?.reachable === true;
  const running = RUNNING.includes(state);
  const next: Exclude<HostAppAction, "status"> = state === "not-set-up" ? "setup" : running ? "close" : "open";
  const copy = ACTION_COPY[next];

  const control = useBackgroundAction(
    async (action: HostAppAction) => {
      const result = await window.api.controlHostApp({ target, app: "lan-mouse", action });
      queryClient.setQueryData(["host-app", "lan-mouse", target.host, target.user], result);
      return result;
    },
    {
      toastTitle: `Lan Mouse on ${profile.name}`,
      resolve: (result: HostAppResult) =>
        !result.reachable
          ? { state: "error", message: result.error ?? "Couldn't reach the host." }
          : result.state === "failed"
            ? { state: "error", message: "It didn't open. The PC may be locked or signed out." }
            : `Lan Mouse is ${LABEL[result.state].toLowerCase()} on ${profile.name}.`,
    },
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm font-medium">Lan Mouse</div>
          <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {state === "not-set-up" ? "One-time setup so it opens on your screen, not hidden in the background." : "Opens on the PC's screen so one keyboard and mouse can move between both."}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {status.isPending ? (
            <SkeletonBar width={72} height={22} radius={8} />
          ) : (
            reachable && <StatusBadge tone={running ? "positive" : state === "failed" || state === "not-installed" ? "warning" : "neutral"}>{LABEL[state]}</StatusBadge>
          )}
          <Button
            size="sm"
            variant={next === "close" ? "outline" : "primary"}
            state={control.buttonState}
            loadingLabel={copy.loading}
            successLabel={copy.success}
            disabled={!reachable || (next === "open" && state === "not-installed")}
            onClick={() => void control.run(next)}
          >
            {copy.label}
          </Button>
        </div>
      </div>
      <ResultLine state={control.state} message={control.message} />
      {data?.error && !reachable && control.state === "idle" && <ResultLine state="warning" message={data.error} />}
      {state === "failed" && reachable && control.state === "idle" && <ResultLine state="warning" message="It didn't open. The PC may be locked or signed out." />}
      <ShareRow host={profile.name} />
    </div>
  );
}

function ShareRow({ host }: { host: string }) {
  const queryClient = useQueryClient();
  const status = useLanMouse();
  const [duration, setDuration] = useState("15");
  const data = status.data;
  const running = data?.running === true;
  const left = minutesLeft(data?.backAt ?? null, Date.now());

  const apply = useBackgroundAction(
    async (share: boolean) => {
      const minutes = Number(duration);
      const result = await window.api.controlLanMouse(share ? { action: "share", minutes: minutes > 0 ? minutes : null } : { action: "stop" });
      queryClient.setQueryData(["lan-mouse"], result);
      return { result, share };
    },
    {
      toastTitle: "Keyboard and mouse",
      resolve: ({ result, share }: { result: LanMouseStatus; share: boolean }) =>
        result.error
          ? { state: "error", message: result.error }
          : share
            ? result.active
              ? `Shared with ${host}. Move the cursor to the screen edge.`
              : { state: "warning", message: "Lan Mouse didn't start sharing." }
            : "Back on this Mac.",
    },
  );

  const label = `Use this Mac's keyboard and mouse on ${host}`;
  return (
    <div className="flex flex-col gap-2 border-t border-[var(--hairline)] pt-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm">{label}</div>
          <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {status.isPending ? (
              <SkeletonBar width={200} height={9} className="mt-1" />
            ) : !running ? (
              "Open Lan Mouse on this Mac first."
            ) : data?.active ? (
              left === null ? "On. Moving the cursor to the screen edge goes to the PC." : `On. Comes back to the Mac by itself in ${left} min.`
            ) : (
              "Off. The cursor stays on this Mac, so it can't wander into a screen you aren't looking at."
            )}
          </div>
        </div>
        <SwitchControl label={label} checked={data?.active === true} disabled={!running || apply.busy} onChange={(checked) => void apply.run(checked)} />
      </div>
      <ResultLine state={apply.state} message={apply.message} />
      <SelectField label="Switch back" value={duration} disabled={!running || apply.busy || data?.active === true} onChange={(event) => setDuration(event.target.value)}>
        {DURATIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
      <p className="text-[11px] leading-snug text-[var(--text-secondary)]">If the cursor gets stuck on the PC, press the release shortcut set in Lan Mouse, or wait for the time above.</p>
      {data?.error && apply.state === "idle" && <ResultLine state="warning" message={data.error} />}
    </div>
  );
}
