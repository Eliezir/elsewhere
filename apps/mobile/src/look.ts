import { useColorScheme } from "react-native";
import { lookStore } from "./pair";
import { papers, type Paper } from "./theme";

/** The colours of the cards, in the theme chosen in Settings. */
export function usePaper(): Paper & { fill: string; tint: string } {
  const { mode, theme } = lookStore.use() ?? { mode: "light", theme: "forest" };
  const system = useColorScheme();
  const { fill, tint, light, dark } = papers[theme];
  return { fill, tint, ...(mode === "dark" || (mode === "system" && system === "dark") ? dark : light) };
}
