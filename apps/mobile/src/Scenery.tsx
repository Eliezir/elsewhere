import type { Place, SceneId } from "@vmc/shared/theme";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from "react-native";
import forest from "../assets/scenery/forest.webp";
import forestOff from "../assets/scenery/forest-off.webp";
import lake from "../assets/scenery/lake.webp";
import lakeOff from "../assets/scenery/lake-off.webp";
import meadow from "../assets/scenery/meadow.webp";
import meadowOff from "../assets/scenery/meadow-off.webp";
import snow from "../assets/scenery/snow.webp";
import snowOff from "../assets/scenery/snow-off.webp";
import night from "../assets/scenery/night.webp";
import nightOff from "../assets/scenery/night-off.webp";
import clouds from "../assets/scenery/clouds.webp";
import cloudsOff from "../assets/scenery/clouds-off.webp";
import fog from "../assets/scenery/fog.webp";
import fogOff from "../assets/scenery/fog-off.webp";
import rain from "../assets/scenery/rain.webp";
import rainOff from "../assets/scenery/rain-off.webp";
import snowday from "../assets/scenery/snowday.webp";
import snowdayOff from "../assets/scenery/snowday-off.webp";
import { useShowing } from "./look";
import { useBetween } from "./Progress";
import type { Scene } from "./theme";

/** Each place, with the cabin's light on and off. */
const pictures: Record<Place, { on: number; off: number }> = {
  forest: { on: forest, off: forestOff },
  lake: { on: lake, off: lakeOff },
  meadow: { on: meadow, off: meadowOff },
  snow: { on: snow, off: snowOff },
  night: { on: night, off: nightOff },
  clouds: { on: clouds, off: cloudsOff },
  fog: { on: fog, off: fogOff },
  rain: { on: rain, off: rainOff },
  snowday: { on: snowday, off: snowdayOff },
};
const placeOf = (scene: SceneId): Place | null => (scene === "clear-light" || scene === "clear-dark" ? null : scene);

/** The place behind the whole screen. The cabin is the PC: its light is on while the PC is, and mist comes up when nobody knows. */
export function Scenery({ scene: state = "on", dim = false, turning, children }: { scene?: Scene; /** Calmer, behind a page of cards. */ dim?: boolean; /** Slowly becomes another state between two moments. */ turning?: { into: Scene; from: number; to: number } | null; children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const { scene, falling, paper } = useShowing();
  const place = placeOf(scene);
  const veil = (opacity: number) => <View style={[StyleSheet.absoluteFill, { backgroundColor: paper.base, opacity }]} />;
  const picture = (light: Scene) => place && <Image source={pictures[place][light === "on" ? "on" : "off"]} resizeMode="cover" fadeDuration={0} accessible={false} style={{ position: "absolute", top: 0, left: 0, width, height }} />;
  return (
    <View style={{ flex: 1, backgroundColor: paper.base, overflow: "hidden" }}>
      <StatusBar style={paper.dark ? "light" : "dark"} />
      {picture(state)}
      {turning && <Turning from={turning.from} to={turning.to}>{picture(turning.into)}</Turning>}
      {falling && !dim && <Falling what={falling} width={width} height={height} />}
      {place && state === "fog" && !dim && veil(0.45)}
      {place && dim && veil(0.6)}
      {children}
    </View>
  );
}

function Turning({ from, to, children }: { from: number; to: number; children: ReactNode }) {
  const opacity = useBetween(from, to);
  return <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>{children}</Animated.View>;
}

/** Where each drop or flake is, as parts of the sheet, and how large. Spread evenly without looking like a grid. */
const SPOTS = Array.from({ length: 26 }, (_, i) => ({ x: (i * 0.618) % 1, y: (i * 0.387 + 0.05) % 1, size: 2.5 + ((i * 7) % 4) * 0.8 }));

/** Two sheets of it at different speeds. Nothing falls when the phone asks for less motion. */
function Falling({ what, width, height }: { what: "rain" | "snow"; width: number; height: number }) {
  const [moves, setMoves] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((less) => setMoves(!less), () => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (less) => setMoves(!less));
    return () => subscription.remove();
  }, []);
  if (!moves) return null;
  const size = { what, width, height };
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" aria-hidden style={StyleSheet.absoluteFill}><Sheet {...size} ms={what === "rain" ? 1_500 : 15_000} /><Sheet {...size} ms={what === "rain" ? 2_100 : 23_000} far /></View>;
}

function Sheet({ what, width, height, ms, far = false }: { what: "rain" | "snow"; width: number; height: number; ms: number; far?: boolean }) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.loop(Animated.timing(value, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    run.start();
    return () => run.stop();
  }, [value, ms]);
  // The same sheet twice, one above the other, so it starts over without a jump.
  const drops = [0, 1].flatMap((sheet) => SPOTS.map(({ x, y, size }, i) => (
    <View key={`${sheet}:${i}`} style={[{ position: "absolute", left: (far ? 1 - x : x) * width, top: (sheet + y) * height }, what === "rain" ? { width: 1.5, height: 22, borderRadius: 1, backgroundColor: "#dbe8ee66" } : { width: size * 1.6, height: size * 1.6, borderRadius: size, backgroundColor: "#ffffffd9" }]} />
  )));
  return <Animated.View style={{ position: "absolute", top: -height, left: 0, width, height: height * 2, opacity: far ? 0.5 : 1, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }] }}>{drops}</Animated.View>;
}
