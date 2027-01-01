import { View } from "react-native";
import { usePaper } from "./look";
import { font } from "./theme";
import { Text } from "./ui";

/** The dot of an agent that's working, or that stopped to ask something. */
export function Now({ asks = false, label = true }: { asks?: boolean; label?: boolean }) {
  const paper = usePaper();
  const ink = asks ? paper.warning : paper.accent;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ink }} />
      {label && <Text kind="small" style={{ color: ink, fontWeight: font.semibold }}>{asks ? "Asks you" : "Now"}</Text>}
    </View>
  );
}
