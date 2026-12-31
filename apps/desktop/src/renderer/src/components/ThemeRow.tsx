import { MODES, THEMES, type Mode } from "@vmc/shared";
import { Check, Palette } from "lucide-react";
import { SettingsRow } from "@/components/ui/Section";
import { prefsOf, useSettings } from "@/lib/settings";

// Real radio buttons under the labels, so the arrow keys and screen readers work by themselves.
const FOCUS = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-ring)]";

export function ThemeRow() {
  const [settings, update] = useSettings();
  const { mode, theme } = settings;
  const setMode = async (next: Mode) => {
    // The window only hears the computer's own setting once the main process lets it through.
    if (next === "system") await window.api.setAppPrefs(prefsOf({ ...settings, mode: next })).catch(() => undefined);
    update({ mode: next });
  };
  return (
    <SettingsRow
      icon={<Palette />}
      title="Theme"
      description="System follows the light or dark setting of this computer."
      control={
        <div role="radiogroup" aria-label="Light or dark" className="flex gap-0.5 rounded-full border border-[var(--hairline)] bg-[var(--inset)] p-0.5">
          {MODES.map(({ id, name }) => (
            <label key={id} className={`ui-row relative cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] has-[:checked]:bg-[var(--accent)] has-[:checked]:text-[var(--on-accent)] ${FOCUS}`}>
              <input type="radio" name="theme-mode" className="absolute inset-0 cursor-pointer opacity-0" checked={mode === id} onChange={() => void setMode(id)} />
              {name}
            </label>
          ))}
        </div>
      }
    >
      <div role="radiogroup" aria-label="Colours" className="grid grid-cols-2 gap-2 min-[1000px]:grid-cols-4">
        {THEMES.map(({ id, name, frame, swatch }) => (
          <label key={id} className={`ui-row relative flex cursor-pointer items-center gap-2.5 rounded-[12px] border border-[var(--hairline)] p-2 text-[13px] font-semibold text-[var(--text-primary)] hover:border-[var(--control-border)] has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[var(--color-muted)] ${FOCUS}`}>
            <input type="radio" name="theme-colours" className="absolute inset-0 cursor-pointer opacity-0" checked={theme === id} onChange={() => update({ theme: id })} />
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[9px] text-white" style={{ background: `linear-gradient(135deg, ${frame} 50%, ${swatch} 50%)` }}>
              {theme === id && <Check size={16} strokeWidth={2.75} />}
            </span>
            {name}
          </label>
        ))}
      </div>
    </SettingsRow>
  );
}
