import { useQuery, useQueryClient } from "@tanstack/react-query";
import { routineDueAt, type Routine, type RoutineKind, type SpaceTarget } from "@vmc/shared";
import { Bell, Boxes, Package } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Segmented } from "@/components/controls";
import { ResultLine, Section, SettingsRow, useAction } from "@/components/ui";
import { Collapse } from "@/components/ui/Collapse";

const EVERY = [
  { value: "off", label: "Off" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
] as const;
const IDLE = [
  { value: "30", label: "30 days" },
  { value: "60", label: "60 days" },
  { value: "90", label: "90 days" },
] as const;

const COPY: Record<RoutineKind, { icon: ReactNode; title: string; hint: (days: number) => string; confirm?: (days: number) => string }> = {
  caches: {
    icon: <Package />,
    title: "Clear package caches",
    hint: () => "npm, pip, Bun and similar downloads",
    confirm: () => "Elsewhere will delete package caches on this schedule without asking again. The pnpm and uv stores and Playwright browsers are left alone, and a cache in use is skipped.",
  },
  parts: {
    icon: <Boxes />,
    title: "Clear old project files",
    hint: (days) => `Dependencies and builds of projects unused for ${days} days`,
    confirm: (days) => `Elsewhere will delete dependencies and build files of projects you haven't worked on for ${days} days, without asking again. Your code stays, and projects in use are skipped.`,
  },
  projects: { icon: <Bell />, title: "Remind me about old projects", hint: (days) => `A notification only, for projects unused for ${days} days` },
};

const date = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function RoutineRow({ target, kind, routine, disabled }: { target: SpaceTarget; kind: RoutineKind; routine: Routine; disabled: boolean }) {
  const client = useQueryClient();
  const copy = COPY[kind];
  const [asking, setAsking] = useState<"week" | "month" | null>(null);
  const save = useAction(
    async (every: Routine["every"], idleDays: Routine["idleDays"]) => {
      client.setQueryData(routinesKey(target), await window.api.setRoutine({ target, kind, every, idleDays }));
    },
    { reject: () => ({ state: "error", message: "Couldn't save the routine." }), onSettled: () => setAsking(null) },
  );
  const next = routineDueAt(routine);
  const facts = [next === null ? null : `Next: ${date(Math.max(next, Date.now()))}`, routine.last && `Last, ${date(routine.last.at)}: ${routine.last.text}`].filter(Boolean).join(" · ");
  const choose = (every: Routine["every"]) => {
    if (every === routine.every) setAsking(null);
    // Turning on deleting needs a yes. Changing how often it runs doesn't.
    else if (every !== "off" && routine.every === "off" && copy.confirm) setAsking(every);
    else void save.run(every, routine.idleDays);
  };
  return (
    <SettingsRow
      icon={copy.icon}
      title={copy.title}
      description={copy.hint(routine.idleDays)}
      disabled={disabled}
      control={<Segmented id={`routine-${kind}-${target?.host ?? "local"}`} label={copy.title} options={EVERY} value={asking ?? routine.every} onChange={(value) => { if (!disabled && !save.busy) choose(value); }} />}
    >
      {asking || routine.every !== "off" || save.state !== "idle" ? (
        <div className="flex flex-col gap-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {kind !== "caches" && (
            <div className="flex items-center gap-2">
              Unused for
              <Segmented id={`routine-idle-${kind}-${target?.host ?? "local"}`} label="Unused for" options={IDLE} value={String(routine.idleDays) as (typeof IDLE)[number]["value"]} onChange={(value) => void save.run(routine.every, Number(value) as Routine["idleDays"])} />
            </div>
          )}
          {facts && <p>{facts}</p>}
          <Collapse open={asking !== null}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-72 text-[var(--text-primary)]">{copy.confirm?.(routine.idleDays)}</p>
              <span className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setAsking(null)}>Cancel</Button>
                <Button variant="primary" size="sm" state={save.buttonState} loadingLabel="Saving…" onClick={() => { if (asking) void save.run(asking, routine.idleDays); }}>Turn on</Button>
              </span>
            </div>
          </Collapse>
          <ResultLine className="empty:hidden" state={save.state} message={save.message} />
        </div>
      ) : null}
    </SettingsRow>
  );
}

const routinesKey = (target: SpaceTarget) => ["cleanup-routines", target?.host ?? "local", target?.user ?? ""];

export function CleanupRoutines({ target, name, available, selected }: { target: SpaceTarget; name: string; available: boolean; selected: boolean }) {
  const routines = useQuery({ queryKey: routinesKey(target), queryFn: () => window.api.getRoutines(target), enabled: available, retry: false, refetchInterval: 60_000 });
  if (!available || !routines.data) return null;
  const data = routines.data;
  return (
    <Section
      level={3}
      title="Routines"
      description={selected ? `Run while Elsewhere is open and ${name} is on. The first run is one full period after you turn it on.` : `Run only while ${name} is the selected computer.`}
    >
      <div className="flex flex-col gap-2">
        {(["caches", "parts", "projects"] as const).map((kind) => <RoutineRow key={kind} target={target} kind={kind} routine={data[kind]} disabled={false} />)}
      </div>
    </Section>
  );
}
