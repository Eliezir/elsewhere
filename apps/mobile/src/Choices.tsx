import { ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import { askToNotify, refreshNotification } from "./background";
import { showPart } from "./check";
import { hiddenStore, notifyStore } from "./pair";
import type { Notify, Part } from "./state";
import { color } from "./theme";
import { Group, Press, Radio, Row, Toggle } from "./ui";

const WHEN: { id: Notify; title: string; detail: string }[] = [
  { id: "away", title: "When I'm out", detail: "While the PC is on and this phone isn't on its network" },
  { id: "always", title: "Always", detail: "While the PC is on, at home too" },
  { id: "never", title: "Never", detail: "No notification" },
];

export function NotifyChoice() {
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
      {blocked && <Press onPress={() => void Linking.openSettings()}><Row lines={3} title="Android is blocking it" detail="Open this app's settings to allow notifications" end={<ChevronRight size={20} color={color.textSoft} />} /></Press>}
    </Group>
  );
}

const SHOWN: { id: Part; title: string; detail: string }[] = [
  { id: "agents", title: "Agents and projects", detail: "What your coding agents ask and what runs in WSL" },
  { id: "lights", title: "Lights", detail: "Needs OpenRGB set up in Elsewhere on Windows" },
  { id: "space", title: "Free up space", detail: "Clears package caches and old build files" },
];

/** Power isn't here: it's what the app is for. */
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
