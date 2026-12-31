import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePaper } from "../src/look";
import { helperStore, wakeStore } from "../src/pair";
import { BackButton, Group, Headline, Press, Row, Scenery, TopBar } from "../src/ui";

/** The PC can't hear the phone while it sleeps, so something at home wakes it. */
export default function Wake() {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const alexa = wakeStore.use();
  const helper = helperStore.use();
  const go = <ChevronRight size={20} color={paper.textSoft} />;
  return (
    <Scenery scene="dawn" dim>
      <TopBar name="Wake the PC" action={<BackButton />} />
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: insets.bottom + 24 }}>
        <Headline text="Wake it." detail="A sleeping PC can't hear this phone, so something at home has to wake it. Choose what you have." />
        <Group title="What wakes it">
          <Press onPress={() => router.push("/helper")}><Row lines={4} first title="Home helper" detail={helper ? "Set up" : "Another computer that stays on at home, like an old laptop. It needs Elsewhere and Tailscale"} end={go} /></Press>
          <Press onPress={() => router.push("/alexa")}><Row lines={4} title="Alexa" detail={alexa ? "Set up" : "An Echo at home and a free service called Voice Monkey. It works without Tailscale"} end={go} /></Press>
        </Group>
      </ScrollView>
    </Scenery>
  );
}
