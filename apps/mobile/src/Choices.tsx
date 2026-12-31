import { MODES, THEMES, type Look } from "@vmc/shared/theme";
import { Check, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { askToNotify, refreshNotification } from "./background";
import { showPart } from "./check";
import { usePaper } from "./look";
import { hiddenStore, lookStore, notifyStore } from "./pair";
import type { Notify, Part } from "./state";
import { color } from "./theme";
import { Group, Press, Radio, Row, Text, Toggle } from "./ui";

export function LookChoice() {
  const paper = usePaper();
  const look = lookStore.use();
  if (!look) return null;
  const choose = (change: Partial<Look>) => void lookStore.update((now) => ({ ...look, ...now, ...change }));
  return (
    <Group title="Theme">
      <View style={{ padding: 12, gap: 14 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Light or dark" style={{ flexDirection: "row", borderRadius: 16, borderWidth: 1, borderColor: paper.line, overflow: "hidden" }}>
          {MODES.map(({ id, name }) => {
            const on = look.mode === id;
            return (
              <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => choose({ mode: id })} android_ripple={{ color: `${paper.accent}22` }} style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", backgroundColor: on ? paper.accent : undefined }}>
                <Text kind="strong" style={on && { color: paper.card }}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Colours" style={{ flexDirection: "row" }}>
          {THEMES.map(({ id, name, swatch }) => {
            const on = look.theme === id;
            return (
              <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => choose({ theme: id })} android_ripple={{ color: `${paper.accent}22`, borderless: true }} style={{ flex: 1, alignItems: "center", gap: 6, paddingVertical: 4 }}>
                <View style={{ borderRadius: 18, borderWidth: 2, padding: 3, borderColor: on ? paper.accent : "transparent" }}>
                  <View style={{ width: 46, height: 46, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: swatch }}>{on && <Check size={20} strokeWidth={3} color={color.light} />}</View>
                </View>
                <Text kind="small" style={on && { color: paper.text }}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Group>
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
    await refreshNotification();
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
