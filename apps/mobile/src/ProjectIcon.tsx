import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { hueOf, letterOf } from "./card";
import { fetchIcons, iconFile } from "./icons";
import { font } from "./theme";
import { Text } from "./ui";

/** Gets the pictures this phone doesn't have yet, and draws again once they're here. */
export function useIcons(icons: (string | null | undefined)[]): void {
  const [, arrived] = useState(0);
  const wanted = [...new Set(icons.flatMap((icon) => icon ?? []))].sort().join();
  useEffect(() => {
    if (wanted) void fetchIcons(wanted.split(",")).then(() => arrived((count) => count + 1), () => {});
  }, [wanted]);
}

/** The project's picture, or its first letter in the colour the notification and the desktop app give it. */
export function ProjectIcon({ name, icon }: { name: string; icon?: string | null }) {
  const path = icon ? iconFile(icon) : null;
  const hue = hueOf(name);
  const tile = { width: 36, height: 36, borderRadius: 10 };
  if (path) return <Image source={{ uri: `file://${encodeURI(path)}` }} resizeMode="contain" fadeDuration={0} accessible={false} style={tile} />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[tile, { alignItems: "center", justifyContent: "center", backgroundColor: `hsl(${hue}, 43%, 29%)` }]}>
      <Text maxFontSizeMultiplier={1} style={{ fontWeight: font.bold, fontSize: 17, lineHeight: 22, color: `hsl(${hue}, 100%, 91%)` }}>{letterOf(name)}</Text>
    </View>
  );
}
