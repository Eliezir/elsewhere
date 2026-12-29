import { View } from "react-native";
import { color, font } from "./theme";
import { Text } from "./ui";

/** The dot of an agent that's working, or that stopped to ask something. */
export function Now({ asks = false, label = true }: { asks?: boolean; label?: boolean }) {
  const ink = asks ? color.warning : color.accent;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ink }} />
      {label && <Text kind="small" style={{ color: ink, fontFamily: font.semibold }}>{asks ? "Asks you" : "Now"}</Text>}
    </View>
  );
}
