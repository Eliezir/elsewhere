import { router } from "expo-router";
import { Check, ChevronLeft } from "lucide-react-native";
import type { ComponentRef, ReactNode, RefObject } from "react";
import { ActivityIndicator, Animated, Image, Pressable, StyleSheet, Text as Base, useWindowDimensions, View, type TextProps, type ViewProps } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import mascot from "../assets/mascot.png";
import dawn from "../assets/scenes/dawn.jpg";
import fog from "../assets/scenes/fog.jpg";
import night from "../assets/scenes/night.jpg";
import on from "../assets/scenes/on.jpg";
import { usePaper } from "./look";
import { useBetween } from "./Progress";
import { color, font, scenes, type Scene } from "./theme";

const pictures = { on, night, fog, dawn };

type Kind = "title" | "strong" | "body" | "small";
export function Text({ kind = "body", style, ...props }: TextProps & { kind?: Kind }) {
  const paper = usePaper();
  return <Base {...props} style={[styles[kind], { color: kind === "small" ? paper.textSoft : paper.text }, style]} />;
}

/** The full-screen landscape. `lift` moves it up to make room for what is on top. */
export function Scenery({ scene, lift = 0, dim = false, turning, children }: { scene: Scene; lift?: number; dim?: boolean; /** Slowly becomes another scene between two moments. */ turning?: { into: Scene; from: number; to: number } | null; children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const tall = Math.max(height, width * 2.22);
  return (
    <View style={{ flex: 1, backgroundColor: scenes[scene].base, overflow: "hidden" }}>
      <StatusBar style="light" />
      <Image source={pictures[scene]} resizeMode="cover" fadeDuration={0} accessible={false} style={{ position: "absolute", top: -lift, left: 0, width, height: tall }} />
      {turning && <Turning {...turning} width={width} height={tall} />}
      {dim && <View style={[StyleSheet.absoluteFill, { backgroundColor: `${scenes[scene].base}99` }]} />}
      {children}
    </View>
  );
}

function Turning({ into, from, to, width, height }: { into: Scene; from: number; to: number; width: number; height: number }) {
  const opacity = useBetween(from, to);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scenes[into].base, opacity }]}>
      <Image source={pictures[into]} resizeMode="cover" fadeDuration={0} accessible={false} style={{ width, height }} />
    </Animated.View>
  );
}

export function TopBar({ name, action }: { name: string; action?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
      <Image source={mascot} style={styles.mascot} accessible={false} />
      <Text kind="strong" numberOfLines={1} style={{ flex: 1, color: color.onDark }}>{name}</Text>
      {action}
    </View>
  );
}

export function RoundButton({ label, icon, onPress }: { label: string; icon: ReactNode; onPress: () => void }) {
  return (
    <View style={{ borderRadius: 24, overflow: "hidden", backgroundColor: color.edge }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} android_ripple={{ color: "#ffffff33" }} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>{icon}</Pressable>
    </View>
  );
}

export const BackButton = () => <RoundButton label="Back" icon={<ChevronLeft size={22} color={color.onDark} />} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;

/** The state in one or two huge words. */
export function Headline({ text, detail, live = false }: { text: string; detail?: string; live?: boolean }) {
  const { width } = useWindowDimensions();
  // Android cuts the tails of letters like g at the end of the last line, so an empty thin line follows it.
  // About half the letter height per letter: short states get big, long ones wrap to two lines.
  const size = Math.round(Math.max(56, Math.min(92, (width - 48) / (text.length * 0.5))));
  const tail = Math.round(size * 0.2);
  return (
    <View style={{ paddingHorizontal: 24, paddingTop: 18, gap: 10 }} accessibilityLiveRegion={live ? "polite" : "none"}>
      <Base accessibilityRole="header" accessibilityLabel={text} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.extrabold, fontSize: size, lineHeight: Math.round(size * 1.02), letterSpacing: size * -0.045, marginBottom: -tail, color: color.onDark }}>{text}<Base style={{ fontSize: 1, lineHeight: tail }}>{"\n "}</Base></Base>
      {detail ? <Text style={{ fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: color.onDarkSoft }}>{detail}</Text> : null}
    </View>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const paper = usePaper();
  return <View {...props} style={[styles.card, { backgroundColor: paper.card }, style]} />;
}

export function Row({ first, icon, title, detail, end, dark = false, lines = dark ? 2 : 1, titleLines = 1 }: { first?: boolean; icon?: ReactNode; title: string; detail: string; end?: ReactNode; dark?: boolean; /** Room for the detail before it's cut. */ lines?: number; titleLines?: number }) {
  const paper = usePaper();
  return (
    <View style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: dark ? color.edge : paper.line }]}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text kind="strong" numberOfLines={titleLines} style={dark && { color: color.onDark }}>{title}</Text>
        <Text kind="small" numberOfLines={lines} style={dark && { color: color.onDarkSoft }}>{detail}</Text>
      </View>
      {end}
    </View>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <Text kind="strong" accessibilityRole="header" style={{ color: color.onDark, paddingHorizontal: 8 }}>{title}</Text>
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

/** The dark panel at the bottom: what you can do now. */
export function Dock({ scene, spot, children }: { scene: Scene; /** For the tour, which points at the panel. */ spot?: RefObject<ComponentRef<typeof View> | null>; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 10) + 8 }}>
      <View ref={spot} collapsable={false} style={[styles.dock, { backgroundColor: scenes[scene].dock }]}>{children}</View>
    </View>
  );
}

export const Keys = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", gap: 8 }}>{children}</View>;

type Tone = "main" | "plain" | "danger";
/** At least 56 dp tall, with the Android ripple. */
export function Key({ label, onPress, tone = "plain", icon, busy = false, disabled = false, stacked = false, grow = 1 }: { label: string; onPress: () => void; tone?: Tone; /** Drawn in the text's colour. */ icon?: (color: string) => ReactNode; busy?: boolean; disabled?: boolean; /** Icon above the label, for three keys side by side. */ stacked?: boolean; grow?: number }) {
  const ink = tone === "main" ? color.ink : color.onDark;
  return (
    <View style={{ flexGrow: grow, flexBasis: 0, borderRadius: 20, overflow: "hidden", backgroundColor: tone === "main" ? color.light : tone === "danger" ? color.danger : color.key, opacity: disabled ? 0.45 : 1 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: disabled || busy }} disabled={disabled || busy} onPress={onPress} android_ripple={{ color: tone === "main" ? "#14664c22" : "#ffffff33" }} style={[styles.key, stacked && styles.stacked]}>
        {busy ? <ActivityIndicator size="small" color={ink} /> : icon?.(ink)}
        <Text kind="strong" numberOfLines={stacked ? 1 : 2} style={{ color: ink, textAlign: "center", flexShrink: 1, ...(stacked ? { fontSize: 14 } : { fontFamily: font.bold }) }}>{label}</Text>
      </Pressable>
    </View>
  );
}

/** A question or an explanation above the keys. */
export function DockText({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, gap: 6 }} accessibilityLiveRegion="polite">
      <Text kind="title" style={{ color: color.onDark }}>{title}</Text>
      {children}
    </View>
  );
}
export const DockLine = ({ tone, children }: { tone?: "warning" | "danger"; children: ReactNode }) => (
  <Text style={{ color: tone === "warning" ? color.amber : tone === "danger" ? color.dangerText : color.onDarkSoft, ...(tone && { fontFamily: font.semibold }) }}>{children}</Text>
);

const styles = StyleSheet.create({
  title: { fontFamily: font.bold, fontSize: 20, lineHeight: 27, letterSpacing: -0.3 },
  strong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 24, minHeight: 58 },
  mascot: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: "#ffffff33" },
  card: { borderRadius: 24, overflow: "hidden" },
  row: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  dock: { borderRadius: 28, borderWidth: 1, borderColor: color.edge, padding: 8, gap: 10 },
  key: { minHeight: 56, flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10 },
  stacked: { flexDirection: "column", gap: 4, minHeight: 66, paddingHorizontal: 4 },
});
