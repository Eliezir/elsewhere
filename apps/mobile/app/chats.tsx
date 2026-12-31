import { Redirect, useLocalSearchParams } from "expo-router";
import { ExternalLink } from "lucide-react-native";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Now } from "../src/Now";
import { openChat } from "../src/chats";
import { useChecked } from "../src/checked";
import { usePaper } from "../src/look";
import { pairStore } from "../src/pair";
import { BackButton, Card, Headline, Press, Row, Scenery, Text, TopBar } from "../src/ui";
import { chatText, waitingFirst } from "../src/words";

/** The T3 Code chats of one agent in one folder. */
export default function Chats() {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const pair = pairStore.use();
  const query = useChecked(pair ?? null);
  if (pair === null) return <Redirect href="/pair" />;
  const agent = query.data?.status?.agents.find((one) => one.id === id);
  const chats = waitingFirst(agent?.chats ?? []);
  return (
    <Scenery scene="on" dim>
      <TopBar name={agent?.repo ?? agent?.project ?? "Chats"} action={<BackButton />} />
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: insets.bottom + 24 }}>
        <Headline text="Chats." detail="From the last hour. They open in T3 Code." />
        <View style={{ paddingHorizontal: 16 }}>
          <Card>
            {chats.map((chat, i) => (
              <Press key={chat.link} onPress={() => openChat(chat)}>
                <Row titleLines={2} first={i === 0} title={chat.title} detail={chatText(chat.state)}
                  end={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>{chat.state !== "quiet" && <Now label={false} asks={chat.state === "waiting"} />}<ExternalLink size={18} color={paper.textSoft} /></View>} />
              </Press>
            ))}
            {chats.length === 0 && <Text kind="small" style={{ paddingHorizontal: 18, paddingVertical: 15 }}>{query.isPending ? "Asking your PC…" : query.data?.status ? "No chat here in the last hour." : "Your PC isn't answering."}</Text>}
          </Card>
        </View>
      </ScrollView>
    </Scenery>
  );
}
