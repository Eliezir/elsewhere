import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AutoSleepEvent, AutoSleepHold, AutoSleepMode, AutoSleepSettings, PublishedSleep } from "@vmc/shared";
import { useEffect, useRef, useState } from "react";
import { Segmented, SliderRow } from "@/components/controls";
import { PanelHeading, useBackgroundAction } from "@/components/ExpandableRow";
import { ResultLine } from "@/components/ui/ResultLine";
import { SkeletonBar } from "@/components/ui/Skeleton";
import { clockTime } from "@/lib/connection";

const KEY = ["local-auto-sleep"];
const MODES = [
  { value: "off", label: "Off" },
  { value: "log", label: "Only log" },
  { value: "sleep", label: "Sleep" },
] as const;

const HOLDS: Record<AutoSleepHold, string> = {
  "not-work": "it isn't in Work mode",
  "in-use": "someone is using it",
  screen: "an app is keeping the screen on",
  "windows-busy": "Windows is busy",
  agent: "an agent is working in WSL",
  build: "a build or test is running in WSL",
  "wsl-busy": "WSL is busy",
  unknown: "the activity check isn't complete yet",
};

const EVENTS: Record<AutoSleepEvent["kind"], (event: AutoSleepEvent) => string> = {
  "would-sleep": () => "Would have gone to sleep",
  slept: (event) => (event.until ? `Slept until ${clockTime(event.until)}` : "Went to sleep"),
  cancelled: () => "Sleep cancelled by activity",
  failed: () => "Windows refused to sleep",
};

type Now = Pick<PublishedSleep, "mode" | "phase" | "hold" | "sleepInMs">;

function nowText({ mode, phase, hold, sleepInMs }: Now): string {
  if (mode === "off") return "Automatic sleep is off.";
  if (phase === "countdown") return "Going to sleep in under a minute.";
  if (hold) return `Awake: ${HOLDS[hold]}.`;
  const minutes = Math.ceil((sleepInMs ?? 0) / 60_000);
  if (mode === "log") return minutes <= 1 ? "Idle. It would be asleep by now." : `Idle. It would sleep in about ${minutes} min.`;
  return `Idle. Sleeps in about ${Math.max(1, minutes)} min.`;
}

export function useAutoSleep() {
  return useQuery({ queryKey: KEY, queryFn: () => window.api.getAutoSleep(), refetchInterval: 5_000, retry: false });
}

/** Automatic sleep of this Windows PC. */
export function AutoSleepPanel() {
  const client = useQueryClient();
  const query = useAutoSleep();
  const state = query.data;
  const [draft, setDraft] = useState<number | null>(null);
  const save = useBackgroundAction(
    async (settings: AutoSleepSettings) => {
      const result = await window.api.setAutoSleep(settings);
      client.setQueryData(KEY, result);
      if (!result.supported) throw new Error("Unavailable");
      return result.mode;
    },
    {
      toastTitle: "Automatic sleep",
      reject: () => "Couldn't change automatic sleep.",
      resolve: (mode: AutoSleepMode) => (mode === "sleep" ? "On. This PC sleeps when nothing is running." : mode === "log" ? "Only logging. This PC stays awake." : "Off. This PC stays awake."),
    },
  );
  const supported = state?.supported ? state : null;
  const mode = supported?.mode ?? "off";

  // The slider reports every step; save once it rests.
  const run = useRef(save.run);
  run.current = save.run;
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => {
      void run.current({ mode, idleMinutes: draft });
      setDraft(null);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [draft, mode]);

  if (state && !supported) return null;
  return (
    <section className="flex flex-col gap-2.5 border-t border-[var(--hairline)] pt-3.5" aria-label="Automatic sleep">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PanelHeading>Automatic sleep</PanelHeading>
        {supported && <Segmented id="auto-sleep-mode" label="Automatic sleep" options={MODES} value={mode} onChange={(value) => void save.run({ mode: value, idleMinutes: supported.idleMinutes })} />}
      </div>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        In Work mode, the PC sleeps when nobody uses it, no agent or build is running, and no app keeps the screen on. You get a one-minute warning first. An open SSH session alone doesn't keep it awake.
      </p>
      {!supported ? <SkeletonBar width={220} height={9} /> : <>
        <SliderRow label="Idle for" value={draft ?? supported.idleMinutes} min={5} max={120} unit=" min" onChange={setDraft} />
        <p className="text-xs" role="status">{nowText(supported)}</p>
        <ResultLine state={save.state} message={save.message} />
        {supported.events.length > 0 && (
          <ul className="space-y-1 text-xs text-[var(--text-secondary)]" aria-label="Recent sleep activity">
            {supported.events.slice(0, 5).map((event) => (
              <li key={event.kind + event.at} className="flex justify-between gap-3">
                <span>{EVENTS[event.kind](event)}</span>
                <span className="tabular-nums">{clockTime(event.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </>}
    </section>
  );
}

/** What the selected PC last reported, read over SSH. */
export function useHostSleep() {
  return useQuery({ queryKey: ["host-sleep"], queryFn: () => window.api.getHostSleep(), refetchInterval: 5_000, retry: false });
}

export function hostSleepText(report: PublishedSleep | null, name: string): string {
  return report ? nowText(report) : `No sleep report from ${name}. Turn it on in Elsewhere on Windows.`;
}

export function HostSleepInfo({ name }: { name: string }) {
  const report = useHostSleep().data ?? null;
  return (
    <div className="flex flex-col gap-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      <p className="text-sm text-[var(--text-primary)]" role="status">{hostSleepText(report, name)}</p>
      {report?.last && <p>{EVENTS[report.last.kind](report.last)} · {clockTime(report.last.at)}</p>}
      <p>Windows decides, because only it can see whether someone is using the PC. Change it there: Elsewhere → Settings → PC &amp; Peripherals → PC mode and sleep.</p>
    </div>
  );
}
