import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { IdleSleepPreview, ShutdownStatus } from "@vmc/shared";
import { Power } from "lucide-react";
import { Button, Segmented, SliderRow, SwitchControl } from "@/components/controls";
import { ExpandableRow, PanelHeading, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { useShutdownStatus } from "@/data/hooks";
import { activeOf } from "@/lib/hosts";
import { useAction } from "@/lib/useAction";
import { useSettings } from "@/lib/settings";

const MODES = [
  { value: "shutdown", label: "Shut down" },
  { value: "sleep", label: "Sleep" },
] as const;

const MAC_PATTERN = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function useShutdown() {
  const [settings, update] = useSettings();
  const profile = activeOf(settings);
  const target = { host: profile.host.trim(), user: profile.user.trim() };
  const status = useShutdownStatus(profile.host, profile.user);
  const state = status.data?.state ?? "off";
  const armed = state !== "off";
  const mode = armed ? (status.data?.action ?? settings.shutdownMode) : settings.shutdownMode;
  return { settings, update, profile, target, status, state, armed, sleeping: mode === "sleep" };
}

/** Settings row: idle sleep / shutdown of the selected host, expanding to the full controls. */
export function ShutdownRow() {
  const { profile, target, status, state, sleeping, settings } = useShutdown();
  const verb = sleeping ? "sleep" : "shut down";
  const description = !target.host || !target.user ? (
    "Add this host's address in Connection first."
  ) : status.isPending ? (
    <SkeletonBar width={240} height={9} className="mt-1" />
  ) : status.data?.reachable === false ? (
    `${profile.name || "The host"} isn't reachable right now.`
  ) : state === "counting-down" ? (
    `${sleeping ? "Sleeping" : "Shutting down"} in ${clock(status.data?.secondsLeft ?? 0)}.`
  ) : state === "watching" ? (
    `On. Idle for ${status.data?.idleForMinutes ?? 0} of ${status.data?.idleMinutes ?? settings.shutdownIdle} min before it will ${verb}.`
  ) : (
    `Off. Turn on to ${verb} ${profile.name || "the host"} when nothing is running.`
  );
  return (
    <ExpandableRow icon={<Power />} title="Power" description={description} actionLabel="View settings">
      <ShutdownPanel />
    </ExpandableRow>
  );
}

function ShutdownPanel() {
  const { settings, update, profile, target, status, state, armed, sleeping } = useShutdown();
  const queryClient = useQueryClient();
  const preview = useQuery({
    queryKey: ["idle-sleep-preview", target.host, target.user],
    queryFn: () => window.api.getIdleSleepPreview({ target }),
    enabled: false,
    retry: false,
  });
  const canWake = MAC_PATTERN.test(profile.mac.trim());
  const name = profile.name || "the host";

  const check = useAction(
    async () => {
      const result = await preview.refetch();
      if (result.isError) throw result.error;
      return result.data as IdleSleepPreview;
    },
    { loadingMessage: "Reading activity on the host…", reject: () => "Couldn't check activity. No sleep decision." },
  );

  const toggle = useBackgroundAction(
    async (enable: boolean) => {
      const result = enable
        ? await window.api.armShutdown({ target, idleMinutes: settings.shutdownIdle, graceSeconds: settings.shutdownGrace, action: settings.shutdownMode })
        : await window.api.disarmShutdown({ target });
      queryClient.setQueryData(["shutdown-status", target.host, target.user], result);
      return { result, enable };
    },
    {
      toastTitle: `Power for ${name}`,
      loadingMessage: "Sending the change to the host…",
      resolve: ({ result, enable }: { result: ShutdownStatus; enable: boolean }) =>
        !result.reachable
          ? { state: "error", message: result.error ?? "Couldn't reach the host." }
          : enable
            ? `On. ${name} will ${settings.shutdownMode === "sleep" ? "sleep" : "shut down"} after ${settings.shutdownIdle} min with nothing running.`
            : "Off. It stays on until you turn it off yourself.",
    },
  );

  const pendingError = toggle.state === "idle" && status.data?.reachable !== true ? status.data?.error : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 text-xs" aria-label="Idle sleep preview">
        <PanelHeading
          action={
            <Button
              size="sm"
              variant="outline"
              state={check.buttonState}
              loadingLabel="Checking…"
              successLabel="Checked"
              disabled={!target.host || !target.user}
              onClick={() => void check.run()}
            >
              Check now
            </Button>
          }
        >
          Idle sleep preview
        </PanelHeading>
        <p className="text-[var(--text-secondary)]">Read-only snapshot. It never arms or triggers a power action.</p>
        <ResultLine state={check.state === "success" ? "idle" : check.state} message={check.message} />
        {preview.data && !check.busy && check.state !== "error" && (
          <div className="rounded-[10px] bg-[var(--inset)] px-3 py-2.5" aria-live="polite">
            <strong>{preview.data.decision === "stay-awake" ? "Would stay awake" : "Not enough information to recommend sleep"}</strong>
            <p className="mt-1 text-[var(--text-secondary)]">Checked at {new Date(preview.dataUpdatedAt).toLocaleTimeString()}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {preview.data.reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2 border-t border-[var(--hairline)] pt-3.5" aria-label="When idle">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PanelHeading>When idle</PanelHeading>
          <Segmented id="idle-mode" label="When idle" options={MODES} value={settings.shutdownMode} onChange={(value) => update({ shutdownMode: value })} />
        </div>
        <div className="flex items-center justify-between gap-4 py-1">
          <div className="min-w-0">
            <div className="text-sm">{sleeping ? "Sleep when nothing is running" : "Shut down when nothing is running"}</div>
            <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {canWake
                ? sleeping
                  ? "Puts the PC to sleep once no agent has written anything and nothing is building. It wakes faster than a full start, and new activity during the warning cancels it."
                  : "Powers the PC off completely once no agent has written anything and nothing is building. Wake brings it back."
                : "Save this host's MAC address first, otherwise you couldn't wake it again from here."}
            </div>
          </div>
          <SwitchControl
            label={sleeping ? "Sleep when nothing is running" : "Shut down when nothing is running"}
            checked={armed}
            disabled={toggle.busy || (!canWake && !armed) || status.data?.reachable === false}
            onChange={(checked) => void toggle.run(checked)}
          />
        </div>
        <ResultLine state={toggle.state} message={toggle.message} />
        {state === "counting-down" && (
          <p className="text-xs text-[var(--status-warning-text)]">
            {`${sleeping ? "Sleeping" : "Shutting down"} in ${clock(status.data?.secondsLeft ?? 0)}.`}
          </p>
        )}
        {pendingError && <ResultLine state="error" message={pendingError} />}
      </section>

      <section className="flex flex-col border-t border-[var(--hairline)] pt-2" aria-label="Timing">
        <SliderRow label="Idle for" hint="How long with no agent activity, no build and low load" value={settings.shutdownIdle} min={5} max={120} unit=" min" onChange={(value) => update({ shutdownIdle: value })} />
        <SliderRow
          label={sleeping ? "Warning before sleep" : "Warning before power off"}
          hint={sleeping ? "If an agent or build starts during this time, it stays awake." : "Windows shows a countdown on the PC. Run shutdown /a there to cancel."}
          value={settings.shutdownGrace}
          min={30}
          max={300}
          unit=" s"
          onChange={(value) => update({ shutdownGrace: value })}
        />
        {armed && <p className="mt-2 text-xs text-[var(--text-secondary)]">Changes to the sliders apply the next time you turn this on.</p>}
      </section>
    </div>
  );
}
