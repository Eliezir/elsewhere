import { MODES, PALETTES, THEMES, type Look, type ThemeId } from "@vmc/shared/theme";
import { findTowns, SKY_WORDS, skyOf, WEATHER_SOURCE } from "@vmc/shared/weather";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Linking, Pressable, StyleSheet, View } from "react-native";
import forest from "../assets/scenery/forest-thumb.webp";
import lake from "../assets/scenery/lake-thumb.webp";
import meadow from "../assets/scenery/meadow-thumb.webp";
import rain from "../assets/scenery/rain-thumb.webp";
import snow from "../assets/scenery/snow-thumb.webp";
import snowday from "../assets/scenery/snowday-thumb.webp";
import { askToNotify, refreshNotification } from "./background";
import { showPart } from "./check";
import { Field } from "./Field";
import { usePaper, useShowing } from "./look";
import { hiddenStore, lookStore, notifyStore, townStore } from "./pair";
import type { Notify, Part } from "./state";
import { font } from "./theme";
import { Group, Key, Keys, Press, Radio, Row, Text, Toggle } from "./ui";

const PICTURES: Partial<Record<ThemeId, number[]>> = { forest: [forest], lake: [lake], meadow: [meadow], snow: [snow], weather: [meadow, rain, snowday] };

export function LookChoice({ toTop }: { /** Scrolls something to the top of the page. */ toTop: (view: ComponentRef<typeof View> | null) => void }) {
  const { paper } = useShowing();
  const look = lookStore.use();
  if (!look) return null;
  const choose = (change: Partial<Look>) => void lookStore.update((now) => ({ ...now, ...change }));
  return (
    <Group title="Theme">
      <View style={{ padding: 14, gap: 14 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12, marginHorizontal: -5 }}>
          {THEMES.map(({ id, name }) => {
            const on = look.theme === id;
            return (
              <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={name} onPress={() => choose({ theme: id })} style={{ width: "33.33%", paddingHorizontal: 5, gap: 6 }}>
                <View style={{ borderRadius: 20, borderWidth: 2, padding: 2, borderColor: on ? paper.accent : "transparent" }}>
                  <View style={{ height: 76, borderRadius: 15, overflow: "hidden", flexDirection: "row", borderWidth: StyleSheet.hairlineWidth, borderColor: paper.line }}>
                    {PICTURES[id]?.map((picture) => <Image key={picture} source={picture} resizeMode="cover" fadeDuration={0} accessible={false} style={{ flex: 1, width: undefined, height: "100%" }} />) ?? <><View style={{ flex: 1, backgroundColor: PALETTES["clear-light"].base }} /><View style={{ flex: 1, backgroundColor: PALETTES["clear-dark"].base }} /></>}
                    {on && <View style={{ position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: paper.main }}><Check size={14} strokeWidth={3} color={paper.onMain} /></View>}
                  </View>
                </View>
                <Text kind="small" style={{ textAlign: "center", ...(on && { color: paper.text, fontWeight: font.semibold }) }}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
        {look.theme === "clear" && (
          <View accessibilityRole="radiogroup" accessibilityLabel="Light or dark" style={{ flexDirection: "row", borderRadius: 24, padding: 3, backgroundColor: paper.key }}>
            {MODES.map(({ id, name }) => {
              const on = look.mode === id;
              return (
                <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => choose({ mode: id })} style={{ flex: 1, minHeight: 48, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: on ? paper.main : undefined }}>
                  <Text kind="strong" style={on && { color: paper.onMain }}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {look.theme === "weather" && <TownChoice toTop={toTop} />}
      </View>
    </Group>
  );
}

/** Typed by hand, so the app never needs to know where someone is. */
function TownChoice({ toTop }: { toTop: (view: ComponentRef<typeof View> | null) => void }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const { weather, paper } = useShowing();
  const town = townStore.use();
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setName(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({ queryKey: ["towns", name], queryFn: () => findTowns(name), enabled: name.length > 1, staleTime: Infinity });
  const note = found.isError ? "Couldn't look for towns. Check the internet and try again." : found.data?.length === 0 ? "No town with that name." : found.isLoading ? "Looking…" : null;
  const done = () => { setChanging(false); setText(""); };
  const source = <Text kind="small" accessibilityRole="link" onPress={() => void Linking.openURL(WEATHER_SOURCE.url).catch(() => {})} style={{ textDecorationLine: "underline", paddingVertical: 14, marginVertical: -8 }}>{`Weather by ${WEATHER_SOURCE.name}`}</Text>;
  if (town && !changing) {
    return (
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text kind="strong" numberOfLines={1}>{town.name}</Text>
            <Text kind="small">{weather ? SKY_WORDS[skyOf(weather.code)] : "No reading yet, so it follows the time of day"}</Text>
          </View>
          <View style={{ width: 140, flexDirection: "row" }}><Key label="Change town" onPress={() => setChanging(true)} /></View>
        </View>
        {source}
      </View>
    );
  }
  return (
    <View ref={box} collapsable={false} style={{ gap: 10 }}>
      {/* The towns it finds come under it, where the keyboard would cover them. */}
      <Field onFocus={() => setTimeout(() => toTop(box.current), 350)} label="Town whose weather you want" value={text} onChange={setText} placeholder="Type its name" />
      {note && <View accessibilityLiveRegion="polite"><Text kind="small">{note}</Text></View>}
      {found.data && found.data.length > 0 && (
        <View style={{ borderRadius: 18, overflow: "hidden", backgroundColor: paper.key }}>
          {found.data.map((each, i) => <Press key={`${each.lat},${each.lon},${each.area}`} onPress={() => void townStore.update(() => each).then(done)}><Row first={i === 0} title={each.name} detail={each.area} /></Press>)}
        </View>
      )}
      {town && <Keys><Key label={`Keep ${town.name}`} onPress={done} /></Keys>}
      <View style={{ gap: 2 }}><Text kind="small">Only the town is sent.</Text>{source}</View>
    </View>
  );
}

const WHEN: { id: Notify; title: string; detail: string }[] = [
  { id: "away", title: "When I'm out", detail: "While the PC is on and this phone isn't on its network" },
  { id: "always", title: "Always", detail: "While the PC is on, at home too" },
  { id: "never", title: "Never", detail: "No notification" },
];

export function NotifyChoice() {
  const paper = usePaper();
  const notify = notifyStore.use() ?? "away";
  const [blocked, setBlocked] = useState(false);
  const choose = async (next: Notify) => {
    await notifyStore.save(next);
    setBlocked(next !== "never" && !(await askToNotify()));
    await refreshNotification(true);
  };
  return (
    <Group title="Notification">
      <View accessibilityRole="radiogroup">
        {WHEN.map(({ id, title, detail }, i) => (
          <Press key={id} role="radio" selected={notify === id} onPress={() => void choose(id)}>
            <Row lines={3} first={i === 0} title={title} detail={detail} end={<Radio on={notify === id} />} />
          </Press>
        ))}
      </View>
      {blocked && <Press onPress={() => void Linking.openSettings()}><Row lines={3} title="Android is blocking it" detail="Open this app's settings to allow notifications" end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>}
    </Group>
  );
}

const SHOWN: { id: Part; title: string; detail: string }[] = [
  { id: "lights", title: "Lights", detail: "Needs OpenRGB set up in Elsewhere on Windows" },
  { id: "finish", title: "Shut down when finished", detail: "Turns the PC off one time, once the work is done" },
  { id: "stats", title: "Disk, memory and CPU", detail: "How full and how busy the PC is" },
  { id: "space", title: "Free up space", detail: "Clears package caches and old build files" },
  { id: "idle", title: "When it's idle", detail: "Sleeps or shuts down when nobody uses it" },
  { id: "agents", title: "Agents", detail: "What your coding agents do, and their questions" },
  { id: "projects", title: "Running projects", detail: "What runs in WSL, and on which port" },
];

/** In the order of the first screen. Power isn't here: it's what the app is for. */
export function PartsChoice() {
  const hidden = hiddenStore.use() ?? [];
  return (
    <Group title="Show in the app">
      {SHOWN.map(({ id, title, detail }, i) => {
        const on = !hidden.includes(id);
        return <Press key={id} role="switch" selected={on} onPress={() => void showPart(id, !on)}><Row lines={3} first={i === 0} title={title} detail={detail} end={<Toggle on={on} />} /></Press>;
      })}
    </Group>
  );
}
