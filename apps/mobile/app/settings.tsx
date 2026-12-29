import { router } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Alert, Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { askToNotify, canPinWidget, pinWidget, refreshNotification } from "../src/background";
import { forgetPair, notifyStore, wakeStore } from "../src/pair";
import type { Notify } from "../src/state";
import { color } from "../src/theme";
import { useVersion } from "../src/updates";
import { Card, Headline, RoundButton, Row, Scenery, Text, TopBar } from "../src/ui";

const CHOICES: { id: Notify; title: string; detail: string }[] = [
  { id: "away", title: "When I'm out", detail: "While the PC is on and this phone isn't on its network" },
  { id: "always", title: "Always", detail: "While the PC is on, at home too" },
  { id: "never", title: "Never", detail: "No notification" },
];

export default function Settings() {
  const insets = useSafeAreaInsets();
  const notify = notifyStore.use() ?? "away";
  const wake = wakeStore.use();
  const [note, setNote] = useState<string | null>(null);
  const version = useVersion();
  const [blocked, setBlocked] = useState(false);
  const choose = async (next: Notify) => {
    await notifyStore.save(next);
    setBlocked(next !== "never" && !(await askToNotify()));
    await refreshNotification();
  };
  const forget = () => Alert.alert("Forget this PC?", "You'll need to scan its pairing code again. The Alexa token is removed too.", [
    { text: "Cancel", style: "cancel" },
    { text: "Forget", style: "destructive", onPress: () => void forgetPair().then(refreshNotification).then(() => router.replace("/pair")) },
  ]);
  return (
    <Scenery scene="on" dim>
      <TopBar name="Elsewhere" action={<RoundButton label="Back" icon={<ChevronLeft size={22} color={color.onDark} />} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />} />
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: insets.bottom + 24 }}>
        <Headline text="Settings." />
        <Group title="Notification">
          <View accessibilityRole="radiogroup">
            {CHOICES.map(({ id, title, detail }, i) => (
              <Press key={id} role="radio" selected={notify === id} onPress={() => void choose(id)}>
                <Row lines={3} first={i === 0} title={title} detail={detail} end={<View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: notify === id ? color.accent : color.textSoft, alignItems: "center", justifyContent: "center" }}>{notify === id && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.accent }} />}</View>} />
              </Press>
            ))}
          </View>
          {blocked && <Press onPress={() => void Linking.openSettings()}><Row lines={3} title="Android is blocking it" detail="Open this app's settings to allow notifications" end={<ChevronRight size={20} color={color.textSoft} />} /></Press>}
        </Group>
        <Group title="From far away">
          <Press onPress={() => router.push("/wake")}><Row lines={3} first title="Wake with Alexa" detail={wake ? "Set up" : "Not set up yet"} end={<ChevronRight size={20} color={color.textSoft} />} /></Press>
          {canPinWidget && <Press onPress={() => void pinWidget().then((ok) => setNote(ok ? null : "This launcher can't add it from here. Hold the home screen and choose Widgets."))}><Row lines={3} title="Add the widget" detail={note ?? "Resize it on the home screen: it shows more when it's larger"} end={<ChevronRight size={20} color={color.textSoft} />} /></Press>}
        </Group>
        <Group title="This PC">
          <Press onPress={forget}><Row lines={3} first title="Forget this PC" detail="Removes the pairing from this phone" /></Press>
        </Group>
        {version && <Group title="This app">
          <Press onPress={version.press}><Row lines={3} first title={version.title} detail={version.detail} /></Press>
        </Group>}
      </ScrollView>
    </Scenery>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <Text kind="strong" accessibilityRole="header" style={{ color: color.onDark, paddingHorizontal: 8 }}>{title}</Text>
      <Card>{children}</Card>
    </View>
  );
}

function Press({ role = "button", selected, onPress, children }: { role?: "button" | "radio"; selected?: boolean; onPress: () => void; children: ReactNode }) {
  return <Pressable accessibilityRole={role} accessibilityState={selected === undefined ? undefined : { checked: selected }} android_ripple={{ color: "#14664c22" }} onPress={onPress}>{children}</Pressable>;
}
