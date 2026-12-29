import type { RgbAction } from "@vmc/shared/rgb";
import { Lightbulb } from "lucide-react";
import { useState } from "react";
import { SwitchControl } from "@/components/controls";

/**
 * The PC's lights as one switch. OpenRGB can't say how the lights are, so it shows the last request the PC took.
 * With none yet it shows on, which is how a PC starts.
 */
export function LightsSwitch({ last, note, disabled = false, tray = false, onSwitch }: {
  last: RgbAction | null;
  /** Shown instead of the state, when the lights can't be switched. */
  note?: string;
  disabled?: boolean;
  /** Inside a menu bar group, which draws its own border. */
  tray?: boolean;
  onSwitch: (action: RgbAction) => Promise<unknown>;
}) {
  // The switch moves at once and falls back to the real state if the PC refuses.
  const [wanted, setWanted] = useState<RgbAction | null>(null);
  const change = async (on: boolean) => {
    if (wanted) return;
    const action = on ? "restore" : "off";
    setWanted(action);
    try {
      await onSwitch(action);
    } finally {
      setWanted(null);
    }
  };
  const detail = wanted ? (wanted === "off" ? "Turning off…" : "Turning on…") : note ?? (last === null ? "Not switched yet" : last === "off" ? "Off" : "On");
  return (
    <div className={tray ? "tray-row" : "flex items-center gap-3 rounded-[12px] border border-[var(--hairline)] px-3 py-2.5"}>
      <Lightbulb size={17} className={tray ? undefined : "shrink-0 text-[var(--accent)]"} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold leading-snug">Lights</span>
        <span className="block text-[11.5px] leading-snug text-[var(--text-secondary)]" aria-live="polite">{detail}</span>
      </span>
      <SwitchControl label="Lights" checked={(wanted ?? last) !== "off"} disabled={disabled} onChange={(on) => void change(on)} />
    </div>
  );
}
