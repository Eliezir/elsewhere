import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { BackHandler, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePaper } from "./look";
import { color } from "./theme";
import { Key, Keys, Text } from "./ui";

export type Spot = ComponentRef<typeof View>;
export interface TourStop { /** What it points at. Without one, or when it isn't on the screen, the card stands alone. */ target?: RefObject<Spot | null>; title: string; text: string }
interface Box { x: number; y: number; width: number; height: number }

const GAP = 6;
/** Wide enough to cover the screen around the spotlight, which is a hole inside one thick border. */
const SHADE = 1400;
const dim = "#021f13cc";

/** Points at the parts of a screen, one at a time. React Joyride does this on the desktop, but it needs a browser. `moved` changes when the screen below may have. */
export function Tour({ stops, moved, onEnd }: { stops: TourStop[]; moved: unknown; onEnd: () => void }) {
  const paper = usePaper();
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const root = useRef<Spot>(null);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const stop = stops[index];

  useEffect(() => {
    const target = stop?.target?.current;
    if (!target) return setBox(null);
    let old = false;
    // Measured against the shade itself, so the status bar doesn't shift it.
    root.current?.measureInWindow((left, top) => target.measureInWindow((x, y, w, h) => { if (!old) setBox(w > 0 && h > 0 ? { x: x - left - GAP, y: y - top - GAP, width: w + GAP * 2, height: h + GAP * 2 } : null); }));
    return () => { old = true; };
  }, [index, moved, width, height]);

  const back = () => (index > 0 ? setIndex(index - 1) : onEnd());
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => subscription.remove();
  });

  if (!stop) return null;
  const last = index === stops.length - 1;
  const above = box !== null && box.y + box.height / 2 > height / 2;
  const place = box === null ? { top: height * 0.3 } : above ? { bottom: Math.max(height - box.y + 14, insets.bottom + 14) } : { top: box.y + box.height + 14 };
  return (
    <View ref={root} collapsable={false} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} onStartShouldSetResponder={() => true} accessibilityViewIsModal>
      {box ? <View pointerEvents="none" style={{ position: "absolute", left: box.x - SHADE, top: box.y - SHADE, width: box.width + SHADE * 2, height: box.height + SHADE * 2, borderWidth: SHADE, borderColor: dim, borderRadius: SHADE + 28 }} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: dim }]} />}
      <View style={[{ position: "absolute", left: 16, right: 16, backgroundColor: paper.fill, borderRadius: 28, padding: 8, gap: 12 }, place]}>
        <View style={{ paddingHorizontal: 14, paddingTop: 12, gap: 4 }} accessibilityLiveRegion="polite">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text kind="title" accessibilityRole="header" style={{ flex: 1, color: color.onDark }}>{stop.title}</Text>
            <Text kind="small" style={{ color: color.onDarkSoft }}>{`${index + 1} of ${stops.length}`}</Text>
          </View>
          <Text style={{ color: color.onDark }}>{stop.text}</Text>
        </View>
        <Keys><Key label={index > 0 ? "Back" : "Skip"} onPress={back} /><Key tone="main" label={last ? "Done" : "Next"} onPress={() => (last ? onEnd() : setIndex(index + 1))} /></Keys>
      </View>
    </View>
  );
}
