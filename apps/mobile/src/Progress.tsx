import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";
import { usePaper } from "./look";

/** The time, on every whole second counted from `since`. */
export function useNow(since = 0): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      timer = setTimeout(tick, 1_000 - ((Date.now() - since) % 1_000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [since]);
  return now;
}

/** Goes from 0 to 1 between two moments, smoothly and without drawing the screen again. */
export function useBetween(from: number, to: number): Animated.Value {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const now = Date.now();
    value.setValue(Math.min(1, Math.max(0, (now - from) / Math.max(1, to - from))));
    const run = Animated.timing(value, { toValue: 1, duration: Math.max(0, to - now), easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [value, from, to]);
  return value;
}

/** Without `to` nobody knows how long it takes, so the bar only moves. */
export function Bar({ label, from, to }: { label: string; from: number; to?: number }) {
  const paper = usePaper();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ height: 6, borderRadius: 3, backgroundColor: paper.key, overflow: "hidden" }}>
      {to === undefined ? <Moving color={paper.accent} /> : <Filling color={paper.accent} from={from} to={to} />}
    </View>
  );
}

const fill = { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 3 } as const;

function Filling({ color, from, to }: { color: string; from: number; to: number }) {
  const [width, setWidth] = useState(0);
  const value = useBetween(from, to);
  return (
    <View style={{ flex: 1 }} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 && <Animated.View style={[fill, { backgroundColor: color, width, transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }]} />}
    </View>
  );
}

function Moving({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  const [still, setStill] = useState(false);
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {}), []);
  useEffect(() => {
    const run = Animated.loop(Animated.timing(value, { toValue: 1, duration: still ? 2_400 : 1_500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    run.start();
    return () => run.stop();
  }, [value, still]);
  const part = width * 0.38;
  // With less motion it only gets brighter and dimmer.
  const move = still
    ? { width, opacity: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.35, 0.9, 0.35] }) }
    : { width: part, transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [-part, width] }) }] };
  return <View style={{ flex: 1 }} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>{width > 0 && <Animated.View style={[fill, { backgroundColor: color }, move]} />}</View>;
}
