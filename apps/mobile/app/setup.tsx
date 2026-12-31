import { Redirect, router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { ScrollView } from "react-native";
import { NotifyChoice, PartsChoice } from "../src/Choices";
import { usePaper } from "../src/look";
import { pairStore, useCanWake, welcomedStore } from "../src/pair";
import { Dock, Group, Headline, Key, Keys, Press, Row, Scenery, TopBar } from "../src/ui";

/** The tutorial starts here: what this phone should show, then a tour of the first screen. It opens after the first pairing, and from Settings. */
export default function Setup() {
  const paper = usePaper();
  const pair = pairStore.use();
  const canWake = useCanWake();
  if (!pair) return <Redirect href="/pair" />;
  const again = welcomedStore.use() === true;
  // The first screen is already open below this one when it comes from Settings.
  const done = (tour?: "1") => void welcomedStore.save(true).catch(() => {}).then(() => router.dismissTo({ pathname: "/", params: { tour } }));
  return (
    <Scenery scene="on" dim>
      <TopBar name="Elsewhere" />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 22, paddingBottom: 24 }}>
        <Headline text={again ? "Choose." : "Paired."} detail="What do you want to use on this phone? You can change it later in Settings." />
        <PartsChoice />
        <NotifyChoice />
        <Group title="From far away">
          <Press onPress={() => router.push("/wake")}><Row lines={3} first title="Wake the PC" detail={canWake ? "Set up" : "Needs a computer that stays on at home, or an Echo. You can do it later"} end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>
        </Group>
      </ScrollView>
      <Dock scene="on"><Keys><Key label="Skip the tour" onPress={() => done()} /><Key tone="main" label="Show me around" onPress={() => done("1")} /></Keys></Dock>
    </Scenery>
  );
}
