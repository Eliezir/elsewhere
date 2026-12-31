import { useQueryClient } from "@tanstack/react-query";
import { MacAddressSchema, type ShutdownStatus } from "@vmc/shared";
import { Power } from "lucide-react";
import { Button, Segmented, SliderRow, SwitchControl } from "@/components/controls";
import { HostSleepInfo, hostSleepText, useHostSleep } from "@/components/AutoSleep";
import { ExpandableRow, PanelHeading, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { useFarWake, useShutdownStatus } from "@/data/hooks";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const MODES = [
  { value: "shutdown", label: "Shut down" },
  { value: "sleep", label: "Sleep" },
] as const;

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function useShutdown() {
  const [settings, update] = useSettings();
  const profile = activeOf(settings);
  const target = { host: profile.host.trim(), user: profile.user.trim() };
  const status = useShutdownStatus(profile.host, profile.user);
  const state = status.data?.state ?? "off";
  const once = status.data?.once === true && state !== "off";
  const armed = state !== "off" && !once;
  const mode = armed ? (status.data?.action ?? settings.shutdownMode) : settings.shutdownMode;
  return { settings, update, profile, target, status, state, once, armed, sleeping: mode === "sleep" };
}

/** Settings row: idle sleep / shutdown of the selected host, expanding to the full controls. */
export function ShutdownRow() {
  const { profile, target, status, state, once, sleeping, settings } = useShutdown();
  const verb = sleeping ? "sleep" : "shut down";
  const windows = useHostSleep().data;
  const description = !target.host || !target.user ? (
    "Add this host's address in Connection first."
  ) : status.isPending ? (
    <SkeletonBar width={240} height={9} className="mt-1" />
  ) : state === "off" && (sleeping || (windows && windows.mode !== "off")) ? (
    hostSleepText(windows ?? null, profile.name || "The PC")
  ) : status.data?.reachable === false ? (
    `${profile.name || "The host"} isn't reachable right now.`
  ) : state === "counting-down" ? (
    `${sleeping ? "Sleeping" : "Shutting down"} in ${clock(status.data?.secondsLeft ?? 0)}.`
  ) : once ? (
    "Shuts down when everything finishes. Cancel it on Home."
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
  const { settings, update, profile, target, status, state, armed, sleeping: running } = useShutdown();
  const sleeping = settings.shutdownMode === "sleep";
  // The choice above differs from what is already on in WSL. Nothing changes there until it is turned off.
  const mismatch = armed && running !== sleeping;
  const queryClient = useQueryClient();
  const far = useFarWake(profile.id);
  const canWake = Boolean(far?.length) || MacAddressSchema.safeParse(profile.mac).success;
  const name = profile.name || "the host";
  // Only Windows can tell whether someone is using the PC, so sleep is decided there. The old WSL watcher can still be turned off.
  const fromWindows = sleeping && !armed;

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
            : `Off. ${name} no longer ${running ? "sleeps" : "shuts down"} when WSL is idle.`,
    },
  );

  const pendingError = toggle.state === "idle" && status.data?.reachable !== true ? status.data?.error : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2" aria-label="When idle">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PanelHeading>When idle</PanelHeading>
          <Segmented id="idle-mode" label="When idle" options={MODES} value={settings.shutdownMode} onChange={(value) => update({ shutdownMode: value })} />
        </div>
        {mismatch ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[var(--status-warning-fill)] px-3.5 py-3">
            <div className="min-w-0 flex-1 basis-64 text-[var(--status-warning-text)]">
              <div className="text-sm font-semibold">{running ? "Sleep is still on" : "Shut down is still on"}</div>
              <div className="mt-0.5 text-xs leading-relaxed">{`${name} will ${running ? "sleep" : "power off"} after ${status.data?.idleMinutes ?? settings.shutdownIdle} min with WSL idle. Turn that off to use ${sleeping ? "Sleep" : "Shut down"} instead.`}</div>
            </div>
            <Button size="sm" variant="primary" state={toggle.buttonState} loadingLabel="Turning off…" successLabel="Off" disabled={status.data?.reachable === false} onClick={() => void toggle.run(false)}>{running ? "Turn off sleep" : "Turn off shut down"}</Button>
          </div>
        ) : fromWindows ? <HostSleepInfo name={name} /> : <div className="flex items-center justify-between gap-4 py-1">
          <div className="min-w-0">
            <div className="text-sm">{sleeping ? "Sleep when nothing is running" : "Shut down when nothing is running"}</div>
            <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {canWake
                ? sleeping
                  ? "Puts the PC to sleep once no agent has written anything and nothing is building. It wakes faster than a full start, and new activity during the warning cancels it."
                  : "Powers the PC off completely once no agent has written anything and nothing is building in WSL. It can't tell whether someone is using Windows. Wake brings it back."
                : "Set up a home helper or Alexa, or save this host's MAC address first, otherwise you couldn't wake it again from here."}
            </div>
          </div>
          <SwitchControl
            label={sleeping ? "Sleep when nothing is running" : "Shut down when nothing is running"}
            checked={armed}
            disabled={toggle.busy || (!canWake && !armed) || status.data?.reachable === false}
            onChange={(checked) => void toggle.run(checked)}
          />
        </div>}
        <ResultLine state={toggle.state} message={toggle.message} />
        {state === "counting-down" && (
          <p className="text-xs text-[var(--status-warning-text)]">
            {`${running ? "Sleeping" : "Shutting down"} in ${clock(status.data?.secondsLeft ?? 0)}.`}
          </p>
        )}
        {pendingError && <ResultLine state="error" message={pendingError} />}
      </section>

      {!fromWindows && !mismatch && <section className="flex flex-col border-t border-[var(--hairline)] pt-2" aria-label="Timing">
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
      </section>}
    </div>
  );
}
