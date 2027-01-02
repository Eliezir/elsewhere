import { router } from "expo-router";
import { Check, ChevronLeft } from "lucide-react-native";
import type { ComponentRef, ReactNode, RefObject } from "react";
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text as Base, useWindowDimensions, View, type TextProps, type ViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import mascot from "../assets/mascot.png";
import { usePaper, useShowing } from "./look";
import { DANGER, font } from "./theme";

export { Scenery } from "./Scenery";

type Kind = "title" | "strong" | "body" | "small";
export function Text({ kind = "body", style, ...props }: TextProps & { kind?: Kind }) {
  const paper = usePaper();
  return <Base {...props} style={[styles[kind], { color: kind === "small" ? paper.textSoft : paper.text }, style]} />;
}

export function TopBar({ name, action }: { name: string; action?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
      <Image source={mascot} style={styles.mascot} accessible={false} />
      <Text kind="strong" numberOfLines={1} style={{ flex: 1 }}>{name}</Text>
      {action}
    </View>
  );
}

export function RoundButton({ label, icon, onPress }: { label: string; /** Drawn in the text's colour. */ icon: (ink: string) => ReactNode; onPress: () => void }) {
  const paper = usePaper();
  return (
    <View style={{ borderRadius: 24, overflow: "hidden", backgroundColor: paper.dark ? paper.key : `${paper.card}a6` }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} android_ripple={{ color: paper.key }} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>{icon(paper.text)}</Pressable>
    </View>
  );
}

export const BackButton = () => <RoundButton label="Back" icon={(ink) => <ChevronLeft size={22} color={ink} />} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;

/** The state in one or two huge words. */
export function Headline({ text, detail, live = false, overPicture = false }: { text: string; detail?: string; live?: boolean; /** The picture isn't dimmed here. */ overPicture?: boolean }) {
  const { scene, paper } = useShowing();
  const { width } = useWindowDimensions();
  // Android cuts the tails of letters like g at the end of the last line, so an empty thin line follows it. Browsers don't, and would make that line tall.
  // About half the letter height per letter: short states get big, long ones wrap to two lines.
  const size = Math.round(Math.max(52, Math.min(82, (width - 48) / (text.length * 0.52))));
  const tail = Platform.OS === "web" ? 0 : Math.round(size * 0.2);
  // Light letters would vanish over the bright sun or moon, which is always on the right half.
  const besideLight = overPicture && (scene === "forest" || scene === "snow" || scene === "night") ? width * 0.53 - 24 : undefined;
  return (
    <View style={{ paddingHorizontal: 24, paddingTop: 18, gap: 10 }} accessibilityLiveRegion={live ? "polite" : "none"}>
      <Base accessibilityRole="header" accessibilityLabel={text} maxFontSizeMultiplier={1.15} style={{ fontWeight: font.bold, fontSize: size, lineHeight: Math.round(size * 1.02), letterSpacing: size * -0.045, marginBottom: -tail, color: paper.text }}>{text}{tail > 0 && <Base style={{ fontSize: 1, lineHeight: tail }}>{"\n "}</Base>}</Base>
      {detail ? <Text style={{ fontWeight: font.medium, fontSize: 17, lineHeight: 24, maxWidth: besideLight }}>{detail}</Text> : null}
    </View>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const paper = usePaper();
  return <View {...props} style={[styles.card, { backgroundColor: paper.sheet }, style]} />;
}

export function Row({ first, icon, title, detail, end, lines = 1, titleLines = 1 }: { first?: boolean; icon?: ReactNode; title: string; detail: string; end?: ReactNode; /** Room for the detail before it's cut. */ lines?: number; titleLines?: number }) {
  const paper = usePaper();
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.line }]}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text kind="strong" numberOfLines={titleLines}>{title}</Text>
        <Text kind="small" numberOfLines={lines}>{detail}</Text>
      </View>
      {end}
    </View>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <Text kind="strong" accessibilityRole="header" style={{ paddingHorizontal: 8 }}>{title}</Text>
      <Card>{children}</Card>
    </View>
  );
}

export function Press({ role = "button", selected, disabled = false, onPress, children }: { role?: "button" | "radio" | "checkbox" | "switch"; selected?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  const paper = usePaper();
  return <Pressable accessibilityRole={role} accessibilityState={{ disabled, ...(selected !== undefined && { checked: selected }) }} disabled={disabled} android_ripple={{ color: `${paper.accent}22` }} onPress={onPress}>{children}</Pressable>;
}

export function Radio({ on }: { on: boolean }) {
  const paper = usePaper();
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? paper.accent : paper.textSoft, alignItems: "center", justifyContent: "center" }}>{on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: paper.accent }} />}</View>
  );
}

export function Toggle({ on }: { on: boolean }) {
  const paper = usePaper();
  return (
    <View style={{ width: 46, height: 28, borderRadius: 14, borderWidth: 2, borderColor: on ? paper.accent : paper.textSoft, backgroundColor: on ? paper.accent : "transparent", alignItems: on ? "flex-end" : "flex-start", justifyContent: "center", paddingHorizontal: 4 }}><View style={{ width: on ? 18 : 14, height: on ? 18 : 14, borderRadius: 9, backgroundColor: on ? paper.card : paper.textSoft }} /></View>
  );
}

export function Tick({ on }: { on: boolean }) {
  const paper = usePaper();
  return (
    <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: on ? paper.accent : paper.textSoft, backgroundColor: on ? paper.accent : "transparent", alignItems: "center", justifyContent: "center" }}>{on && <Check size={15} strokeWidth={3} color={paper.card} />}</View>
  );
}

/** The panel at the bottom: what you can do now. */
export function Dock({ spot, children }: { /** For the tour, which points at the panel. */ spot?: RefObject<ComponentRef<typeof View> | null>; children: ReactNode }) {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 10) + 8 }}>
      <View ref={spot} collapsable={false} style={[styles.dock, { backgroundColor: paper.sheet, borderColor: paper.line }]}>{children}</View>
    </View>
  );
}

export const Keys = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 8 }}>{children}</View>;

type Tone = "main" | "plain" | "danger";
/** At least 56 dp tall, with the Android ripple. */
export function Key({ label, onPress, tone = "plain", icon, busy = false, disabled = false, stacked = false, grow = 1 }: { label: string; onPress: () => void; tone?: Tone; /** Drawn in the text's colour. */ icon?: (color: string) => ReactNode; busy?: boolean; disabled?: boolean; /** Icon above the label, for three keys side by side. */ stacked?: boolean; grow?: number }) {
  const paper = usePaper();
  const ink = tone === "main" ? paper.onMain : tone === "danger" ? "#ffffff" : paper.text;
  return (
    <View style={{ flexGrow: grow, flexBasis: 0, borderRadius: 26, overflow: "hidden", backgroundColor: tone === "main" ? paper.main : tone === "danger" ? DANGER : paper.key, opacity: disabled ? 0.45 : 1 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: disabled || busy }} disabled={disabled || busy} onPress={onPress} android_ripple={{ color: `${ink}22` }} style={[styles.key, stacked && styles.stacked]}>
        {busy ? <ActivityIndicator size="small" color={ink} /> : icon?.(ink)}
        <Text kind="strong" numberOfLines={stacked ? 1 : 2} style={{ color: ink, textAlign: "center", flexShrink: 1, ...(stacked ? { fontSize: 14 } : { fontWeight: font.bold }) }}>{label}</Text>
      </Pressable>
    </View>
  );
}

/** A question or an explanation above the keys. */
export function DockText({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, gap: 6 }} accessibilityLiveRegion="polite">
      <Text kind="title">{title}</Text>
      {children}
    </View>
  );
}
export function DockLine({ tone, children }: { tone?: "warning" | "danger"; children: ReactNode }) {
  const paper = usePaper();
  return <Text style={{ color: tone ? paper[tone] : paper.textSoft, ...(tone && { fontWeight: font.semibold }) }}>{children}</Text>;
}

const styles = StyleSheet.create({
  title: { fontWeight: font.bold, fontSize: 20, lineHeight: 27, letterSpacing: -0.3 },
  strong: { fontWeight: font.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontWeight: font.regular, fontSize: 15, lineHeight: 22 },
  small: { fontWeight: font.regular, fontSize: 13, lineHeight: 18 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 24, minHeight: 58 },
  mascot: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: "#ffffff33" },
  card: { borderRadius: 24, overflow: "hidden" },
  row: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  dock: { borderRadius: 34, borderWidth: StyleSheet.hairlineWidth, padding: 8, gap: 10 },
  key: { minHeight: 56, flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10 },
  stacked: { flexDirection: "column", gap: 4, minHeight: 66, paddingHorizontal: 4 },
});
