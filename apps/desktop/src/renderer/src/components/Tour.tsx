import { useEffect, useId, useRef, useState } from "react";
import { EVENTS, Joyride, type TooltipRenderProps } from "react-joyride";
import { Button } from "@/components/controls";
import { FeatureRows } from "@/components/Features";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings, type Settings } from "@/lib/settings";
import { tourStops } from "@/lib/tour";
import { Panel } from "@/views/overview/parts";

function Bubble({ index, size, isLastStep, step, controls, tooltipProps }: TooltipRenderProps) {
  const id = useId();
  const next = useRef<HTMLDivElement>(null);
  // Each stop starts at its main button, so Enter walks through the tour.
  useEffect(() => next.current?.querySelector("button")?.focus({ preventScroll: true }), [index]);
  useEffect(() => {
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape") controls.skip(); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [controls]);
  return (
    <div {...tooltipProps} role="dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className="flex w-[min(340px,86vw)] flex-col gap-4 rounded-[18px] bg-[var(--color-background)] p-5 text-left text-[var(--text-primary)]">
      <div>
        <h2 id={`${id}-title`} className="home-heading">{step.title}</h2>
        <p id={`${id}-text`} className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{step.content}</p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-[var(--text-secondary)]">{index + 1} of {size}</span>
        <div className="flex items-center gap-2">
          {index > 0 ? <Button size="sm" variant="ghost" onClick={() => controls.prev()}>Back</Button> : <Button size="sm" variant="ghost" onClick={() => controls.skip()}>Skip</Button>}
          <div ref={next}><Button size="sm" variant="primary" onClick={() => controls.next()}>{isLastStep ? "Done" : "Next"}</Button></div>
        </div>
      </div>
    </div>
  );
}

/** Points at the parts of Home, one at a time. Started from Settings it first asks again what to use. */
export function Tour({ ask, onEnd }: { ask: boolean; onEnd: () => void }) {
  const [settings, update] = useSettings();
  // Decided once, so nothing moves under someone halfway through.
  const [steps, setSteps] = useState(() => (ask ? null : stopsOf(settings)));
  return (
    <>
      <Panel title="What do you want to use?" description="What you turn off disappears from the app and stops running." open={steps === null} onClose={onEnd}>
        <div className="flex flex-col gap-2"><FeatureRows features={settings.features} onChange={(features) => update({ features })} /></div>
        <div className="flex justify-end"><Button variant="primary" onClick={() => setSteps(stopsOf(settings))}>Show me around</Button></div>
      </Panel>
      {steps && (
        <Joyride run continuous steps={steps} tooltipComponent={Bubble}
          options={{ skipBeacon: true, blockTargetInteraction: true, overlayClickAction: false, dismissKeyAction: false, overlayColor: "var(--tour-shade)", arrowColor: "var(--color-background)", spotlightPadding: 6, spotlightRadius: 16, scrollDuration: 0, scrollOffset: 90, zIndex: 60 }}
          onEvent={({ type }) => { if (type === EVENTS.TOUR_END) onEnd(); }} />
      )}
    </>
  );
}

function stopsOf(settings: Settings) {
  return tourStops(settings.features, { mac: window.api.platform === "darwin", pc: hostKind(activeOf(settings)) === "pc" })
    .map(({ target, title, text }) => ({ target, title, content: text }));
}
