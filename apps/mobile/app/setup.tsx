import { Redirect, router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { ScrollView } from "react-native";
import { NotifyChoice, PartsChoice } from "../src/Choices";
import { pairStore, wakeStore, welcomedStore } from "../src/pair";
import { color } from "../src/theme";
import { Dock, Group, Headline, Key, Keys, Press, Row, Scenery, TopBar } from "../src/ui";

/** Right after the first pairing: what this phone should show. Everything here is also in Settings. */
export default function Setup() {
  const pair = pairStore.use();
  const wake = wakeStore.use();
  if (!pair) return <Redirect href="/pair" />;
  const done = () => void welcomedStore.save(true).catch(() => {}).then(() => router.replace("/"));
  return (
    <Scenery scene="on" dim>
      <TopBar name="Elsewhere" />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 22, paddingBottom: 24 }}>
        <Headline text="Paired." detail="Choose what you want on this phone. You can change it later in Settings." />
        <PartsChoice />
        <NotifyChoice />
        <Group title="From far away">
          <Press onPress={() => router.push("/wake")}><Row lines={3} first title="Wake with Alexa" detail={wake ? "Set up" : "Needs an Echo at home. You can do it later"} end={<ChevronRight size={20} color={color.textSoft} />} /></Press>
        </Group>
      </ScrollView>
      <Dock scene="on"><Keys><Key tone="main" label="Done" onPress={done} /></Keys></Dock>
    </Scenery>
  );
}
