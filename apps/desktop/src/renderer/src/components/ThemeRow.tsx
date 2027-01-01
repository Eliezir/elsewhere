import { MODES, SKY_WORDS, skyOf, THEMES, WEATHER_SOURCE, type Mode, type ThemeId } from "@vmc/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, MapPin, Palette } from "lucide-react";
import { useEffect, useState } from "react";
import { pictureOf } from "@/components/Backdrop";
import { Button, TextField } from "@/components/controls";
import { SettingsRow } from "@/components/ui/Section";
import { prefsOf, useSettings } from "@/lib/settings";
import { useShowing } from "@/lib/theme";

// Real radio buttons under the labels, so the arrow keys and screen readers work by themselves.
const FOCUS = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-ring)]";

const PICTURES: Record<Exclude<ThemeId, "weather">, string> = {
  forest: `url("${pictureOf("forest")}") 60% 22% / 190%`,
  lake: `url("${pictureOf("lake")}") 60% 22% / 190%`,
  meadow: `url("${pictureOf("meadow")}") 60% 22% / 190%`,
  snow: `url("${pictureOf("snow")}") 60% 22% / 190%`,
  clear: "linear-gradient(115deg, #ffffff 49.6%, #22272c 50%)",
};
/** The Weather card: a sunny, a rainy and a snowy strip. */
const SKIES = ["meadow", "rain", "snowday"] as const;

export function ThemeRow() {
  const [settings, update] = useSettings();
  const { mode, theme } = settings;
  const { scene } = useShowing();
  const choose = async (next: { mode?: Mode; theme?: ThemeId }) => {
    const look = { ...settings, ...next };
    // The window only hears the computer's own setting once the main process lets it through.
    if (look.theme === "clear" && look.mode === "system") await window.api.setAppPrefs(prefsOf(look, scene)).catch(() => undefined);
    update(next);
  };
  return (
    <SettingsRow icon={<Palette />} title="Theme" description="The place behind the app. The cabin is your PC: its light is on while the PC is.">
      <div className="flex flex-col gap-4 pb-1">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2.5">
          {THEMES.map(({ id, name }) => (
            <label key={id} className={`group relative flex cursor-pointer flex-col gap-1.5 rounded-[14px] text-[13px] font-medium text-[var(--text-secondary)] has-[:checked]:font-semibold has-[:checked]:text-[var(--text-primary)] ${FOCUS}`}>
              <input type="radio" name="theme" className="absolute inset-0 z-10 cursor-pointer opacity-0" checked={theme === id} onChange={() => void choose({ theme: id })} />
              <span aria-hidden className="relative flex overflow-hidden aspect-[16/9] rounded-[14px] outline-2 outline-offset-2 outline-transparent shadow-[inset_0_0_0_1px_var(--hairline)] transition-[outline-color] duration-[var(--dur-fast)] group-hover:outline-[var(--hairline)] group-has-[:checked]:outline-[var(--accent)]" style={id === "weather" ? undefined : { background: PICTURES[id] }}>
                {id === "weather" && SKIES.map((place) => <span key={place} className="flex-1" style={{ background: `url("${pictureOf(place)}") 38% 62% / auto 210%` }} />)}
                {theme === id && <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-[var(--main)] text-[var(--on-main)]"><Check size={14} strokeWidth={3} /></span>}
              </span>
              <span className="px-1">{name}</span>
            </label>
          ))}
        </div>
        {theme === "clear" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-secondary)]">{window.api.seeThrough ? "No picture. Your desktop shows through, out of focus." : "No picture, only a soft colour."}</span>
            <div role="radiogroup" aria-label="Light or dark" className="flex gap-0.5 rounded-full bg-[var(--inset)] p-0.5">
              {MODES.map(({ id, name }) => (
                <label key={id} className={`ui-pressable relative cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] has-[:checked]:bg-[var(--main)] has-[:checked]:text-[var(--on-main)] ${FOCUS}`}>
                  <input type="radio" name="theme-mode" className="absolute inset-0 cursor-pointer opacity-0" checked={mode === id} onChange={() => void choose({ mode: id })} />
                  {name}
                </label>
              ))}
            </div>
          </div>
        )}
        {theme === "weather" && <TownChoice />}
      </div>
    </SettingsRow>
  );
}

/** Typed by hand, so the app never needs to know where someone is. */
function TownChoice() {
  const [{ town }, update] = useSettings();
  const { weather } = useShowing();
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setName(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({ queryKey: ["towns", name], queryFn: () => window.api.findTowns(name), enabled: name.length > 1, retry: false, staleTime: Infinity });
  const note = found.isError ? "Couldn't look for towns. Check your internet and try again." : found.data?.length === 0 ? "No town with that name." : found.isLoading ? "Looking…" : null;
  const source = <button type="button" className="cursor-pointer underline underline-offset-2" onClick={() => void window.api.openWeatherSource()}>{`Weather by ${WEATHER_SOURCE.name}`}</button>;

  if (town && !changing) {
    return (
      <div className="flex items-center gap-3">
        <MapPin size={17} aria-hidden className="shrink-0 text-[var(--accent)]" />
        <div className="min-w-0 flex-1" role="status">
          <div className="truncate text-[13px] font-semibold">{town.name}</div>
          <div className="truncate text-xs text-[var(--text-secondary)]">{weather ? SKY_WORDS[skyOf(weather.code)] : "No reading yet, so it follows the time of day"} · {source}</div>
        </div>
        <Button size="sm" variant="outline" onClick={() => setChanging(true)}>Change town</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5">
      <TextField label="Town whose weather you want" placeholder="Type its name" autoComplete="off" spellCheck={false} value={text} onChange={setText} />
      <div role="status" className="text-xs text-[var(--text-secondary)] empty:hidden">{note}</div>
      {found.data && found.data.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Towns found">
          {found.data.map((each) => (
            <li key={`${each.lat},${each.lon},${each.area}`}>
              <button type="button" className="ui-pressable flex min-h-10 w-full items-center gap-2.5 rounded-[12px] bg-[var(--control)] px-3 text-left text-[13px] hover:bg-[var(--state-subtle-hover)]"
                onClick={() => { update({ town: each }); setChanging(false); setText(""); }}>
                <MapPin size={15} aria-hidden className="shrink-0 text-[var(--accent)]" />
                <span className="min-w-0 truncate"><strong className="font-semibold">{each.name}</strong>{each.area && <span className="text-[var(--text-secondary)]">{` ${each.area}`}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
        <span>Only the town is sent. {source}</span>
        {town && <Button size="sm" variant="ghost" onClick={() => { setChanging(false); setText(""); }}>Keep {town.name}</Button>}
      </div>
    </div>
  );
}
