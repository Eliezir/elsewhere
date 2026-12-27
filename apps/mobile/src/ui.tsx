import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text as Base, View, type TextProps, type ViewProps } from "react-native";
import { color, font } from "./theme";

type Kind = "display" | "title" | "strong" | "body" | "small";

export function Text({ kind = "body", style, ...props }: TextProps & { kind?: Kind }) {
  return <Base {...props} style={[styles[kind], style]} />;
}

export function Card({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.card, style]} />;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text kind="title" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>{title}</Text>
      {children}
    </View>
  );
}

export function Row({ first, icon, title, detail, end }: { first?: boolean; icon?: ReactNode; title: string; detail: string; end?: ReactNode }) {
  return (
    <View style={[styles.row, !first && styles.divided]}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text kind="strong" numberOfLines={1}>{title}</Text>
        <Text kind="small" numberOfLines={1}>{detail}</Text>
      </View>
      {end}
    </View>
  );
}

type Tone = "primary" | "outline" | "danger" | "quiet";

/** At least 48 dp tall, with the Android ripple. */
export function Button({ label, onPress, tone = "outline", busy = false, disabled = false, stacked = false, icon, style }: { label: string; onPress: () => void; tone?: Tone; busy?: boolean; disabled?: boolean; /** Icon above the label, for narrow buttons side by side. */ stacked?: boolean; icon?: ReactNode; style?: ViewProps["style"] }) {
  const filled = tone === "primary" || tone === "danger";
  return (
    <View style={[styles.buttonClip, stacked && { borderRadius: 16 }, style]}>
      <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: disabled || busy }} disabled={disabled || busy} onPress={onPress}
        android_ripple={{ color: filled ? "#ffffff33" : "#14664c22" }}
        style={[styles.button, tone === "primary" && { backgroundColor: color.accent }, tone === "danger" && { backgroundColor: color.danger }, tone === "outline" && styles.outline, stacked && styles.stacked, disabled && { opacity: 0.45 }]}>
        {busy ? <ActivityIndicator size="small" color={filled ? "white" : color.accent} /> : icon}
        <Text kind="strong" style={{ color: filled ? "white" : tone === "quiet" ? color.textSoft : color.text }}>{label}</Text>
      </Pressable>
    </View>
  );
}

export function Meter({ label, value, dark = false }: { label: string; value: number; dark?: boolean }) {
  const now = Math.round(Math.max(0, Math.min(100, value)));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now }} style={[styles.track, dark && { backgroundColor: "#ffffff26" }]}>
      <View style={{ width: `${now}%`, height: "100%", borderRadius: 99, backgroundColor: now >= 90 ? color.amber : dark ? "#aae9ba" : color.accent }} />
    </View>
  );
}

const styles = StyleSheet.create({
  display: { fontFamily: font.display, fontSize: 26, lineHeight: 32, color: color.text },
  title: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: color.forest },
  strong: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: color.text },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.text },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: color.textSoft },
  card: { backgroundColor: color.card, borderRadius: 18, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
  buttonClip: { borderRadius: 99, overflow: "hidden" },
  button: { minHeight: 48, borderRadius: 99, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18 },
  stacked: { flexDirection: "column", gap: 4, borderRadius: 16, paddingHorizontal: 6, paddingVertical: 12 },
  outline: { borderWidth: 1, borderColor: color.line, backgroundColor: color.card },
  track: { height: 8, borderRadius: 99, backgroundColor: color.inset, overflow: "hidden" },
});
