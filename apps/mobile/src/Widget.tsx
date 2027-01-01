import type { ReactNode } from "react";
import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { Place, SceneId } from "@vmc/shared/theme";
import forest from "../assets/scenery/forest-wide.webp";
import forestOff from "../assets/scenery/forest-wide-off.webp";
import lake from "../assets/scenery/lake-wide.webp";
import lakeOff from "../assets/scenery/lake-wide-off.webp";
import meadow from "../assets/scenery/meadow-wide.webp";
import meadowOff from "../assets/scenery/meadow-wide-off.webp";
import snow from "../assets/scenery/snow-wide.webp";
import snowOff from "../assets/scenery/snow-wide-off.webp";
import night from "../assets/scenery/night-wide.webp";
import nightOff from "../assets/scenery/night-wide-off.webp";
import clouds from "../assets/scenery/clouds-wide.webp";
import cloudsOff from "../assets/scenery/clouds-wide-off.webp";
import fog from "../assets/scenery/fog-wide.webp";
import fogOff from "../assets/scenery/fog-wide-off.webp";
import rain from "../assets/scenery/rain-wide.webp";
import rainOff from "../assets/scenery/rain-wide-off.webp";
import snowday from "../assets/scenery/snowday-wide.webp";
import snowdayOff from "../assets/scenery/snowday-wide-off.webp";
import type { Checked } from "./check";
import { secondsLeft } from "./state";
import { paperOf, sceneOf, type Paper } from "./theme";
import { clock, headline as headlineOf, shortText } from "./words";

/** Each place, with the cabin's light on and off. */
const pictures: Record<Place, [on: number, off: number]> = {
  forest: [forest, forestOff],
  lake: [lake, lakeOff],
  meadow: [meadow, meadowOff],
  snow: [snow, snowOff],
  night: [night, nightOff],
  clouds: [clouds, cloudsOff],
  fog: [fog, fogOff],
  rain: [rain, rainOff],
  snowday: [snowday, snowdayOff],
};
const ICONS = {
  moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  retry: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  yes: '<path d="M20 6 9 17l-5-5"/>',
  "power-off": '<path d="M18.36 6.64A9 9 0 0 1 20.77 15"/><path d="M6.16 6.16a9 9 0 1 0 12.68 12.68"/><path d="M12 2v4"/><path d="m2 2 20 20"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  no: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
type Colour = `#${string}`;
interface Key { icon: keyof typeof ICONS; label: string; action: string; uri?: string; /** Filled. The first one always is. */ lit?: boolean }

const retry: Key = { icon: "retry", label: "Check again", action: "CHECK" };
/** Shutting down always asks in the app. Sleep is one tap, because the phone can undo it. */
function keysOf(view: WidgetView): Key[] {
  if (!view.checked) return [];
  const { state, memory } = view.checked;
  const wake: Key = view.canWake ? { icon: "sun", label: "Wake", action: "WAKE" } : { icon: "sun", label: "Wake", action: "OPEN_URI", uri: "elsewhere:///wake" };
  if (view.question) return [{ icon: "yes", label: "Sleep anyway", action: "SLEEP_ANYWAY" }, { icon: "no", label: "Cancel", action: "CHECK" }];
  if (state === "leaving" && memory.sent && memory.sent.action !== "sleep" && memory.canCancel && secondsLeft(memory.sent, view.checked.at) > 1) return [{ icon: "sun", label: "Keep it on", action: "KEEP" }];
  if (state === "leaving" || state === "waking" || state === "restarting") return [retry];
  if (state === "on") return [{ icon: "moon", label: "Sleep", action: "SLEEP" }, { icon: "power", label: "Shut down", action: "OPEN_URI", uri: "elsewhere:///?ask=shutdown" },
    ...(memory.finish ? [{ icon: "power-off", label: "Don't shut down when finished", action: "UNFINISH", lit: true } as const] : memory.canFinish ? [{ icon: "power-off", label: "Shut down when finished", action: "FINISH" } as const] : []),
    ...(memory.lights ? [{ icon: "bulb", label: "Lights", action: "LIGHTS" } as const] : [])];
  if (state === "asleep" || state === "off") return [wake];
  if (state === "tailscale-off") return [{ icon: "power", label: "Turn Tailscale on", action: "OPEN_URI", uri: "elsewhere-tailscale://on" }, retry];
  if (state === "no-answer" || state === "not-woken") return [wake, retry];
  return [retry];
}

export interface WidgetView {
  /** Null when no PC is paired. */
  checked: Checked | null;
  canWake: boolean;
  /** What the chosen theme shows now. */
  scene: SceneId;
  /** Asked in the widget itself, after the PC said it's busy. */
  question?: string;
  /** Replaces the short line, when an action failed. */
  problem?: string;
}

/** The picture's own size. The library stretches it to the size it's given, so that size must keep this shape. */
const PICTURE = { width: 900, height: 600 };
const extrabold = "Figtree_800ExtraBold";
const semibold = "Figtree_600SemiBold";
const Line = ({ text, ink, size = 13, bold = false, lines = 1 }: { text: string; ink: Paper["text"]; size?: number; bold?: boolean; lines?: number }) => <TextWidget text={text} maxLines={lines} truncate="END" style={{ color: ink as Colour, fontSize: size, fontFamily: bold ? semibold : "Figtree_500Medium" }} />;

function RoundKey({ item, main, paper }: { item: Key; main: boolean; paper: Paper }) {
  return (
    <FlexWidget accessibilityLabel={item.label} clickAction={item.action} clickActionData={item.uri ? { uri: item.uri } : {}}
      style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: (main ? paper.main : `${paper.card}e6`) as Colour }}>
      <SvgWidget style={{ width: 21, height: 21 }} svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${main ? paper.onMain : paper.text}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[item.icon]}</svg>`} />
    </FlexWidget>
  );
}

/**
 * One widget for every size. It drops to one line and fewer buttons when small, and adds what the PC is doing when large.
 * It only shows what the last check found, so the time of that check is on it whenever there's room.
 */
export function PcWidget({ view, width, height }: { view: WidgetView; width: number; height: number }): React.JSX.Element {
  const { checked, scene } = view;
  const paper = paperOf(scene);
  const ink = paper.text;
  const place = scene === "clear-light" || scene === "clear-dark" ? null : scene;
  const bar = height < 120;
  const narrow = width < 250;
  const tall = height >= 260 && !narrow;
  const keys = keysOf(view).slice(0, bar && narrow ? 1 : bar || narrow ? 2 : 4);
  const headline = checked ? headlineOf(checked.state, checked.memory) : "No PC yet.";
  const line = view.question ?? view.problem ?? (checked ? shortText(checked.state, checked.memory, checked.at) : "Open the app to pair it");
  const room = width - 40 - (bar ? keys.length * 56 : 0);
  // About half the letter height per letter, so the longest state still fits a small widget.
  const size = Math.round(Math.min(tall ? 52 : bar ? 25 : narrow ? 30 : 42, room / (headline.length * 0.53)));
  const words = (
    <FlexWidget style={{ flexDirection: "column", width: room }}>
      {!bar && <Line ink={ink} bold text={`${checked?.memory.name ?? "Elsewhere"}${checked && !narrow ? ` · Checked ${clock(checked.at)}` : ""}`} />}
      <TextWidget text={headline} maxLines={1} allowFontScaling={false} style={{ color: ink as Colour, fontSize: size, fontFamily: extrabold, letterSpacing: -0.04 }} />
      {!(bar && narrow) && <Line ink={ink} text={line} lines={bar ? 1 : 2} />}
    </FlexWidget>
  );
  const buttons: ReactNode = <FlexWidget style={{ flexDirection: "row", flexGap: 8 }}>{keys.map((item, i) => <RoundKey key={item.action} paper={paper} item={item} main={i === 0 || item.lit === true} />)}</FlexWidget>;
  const cover = Math.max(width / PICTURE.width, height / PICTURE.height);
  const details = tall && checked?.state === "on" ? checked : null;
  return (
    <OverlapWidget clickAction="OPEN_APP" accessibilityLabel={`${checked?.memory.name ?? "Your PC"}: ${headline} ${line}`} style={{ width: "match_parent", height: "match_parent", borderRadius: 28, overflow: "hidden", backgroundColor: paper.base as Colour }}>
      {place && <ImageWidget image={pictures[place][!checked || sceneOf(checked.state) === "on" ? 0 : 1]} imageWidth={Math.ceil(PICTURE.width * cover)} imageHeight={Math.ceil(PICTURE.height * cover)} resizeMode="cover" radius={28} style={{ width: "match_parent", height: "match_parent" }} />}
      <FlexWidget style={{ width: "match_parent", height: "match_parent", borderRadius: 28, backgroundGradient: { from: `${paper.base}cc` as Colour, to: `${paper.base}${bar ? "80" : "38"}` as Colour, orientation: bar ? "LEFT_RIGHT" : "TOP_BOTTOM" } }} />
      {bar ? (
        <FlexWidget style={{ width: "match_parent", height: "match_parent", paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>{words}{buttons}</FlexWidget>
      ) : (
        <FlexWidget style={{ width: "match_parent", height: "match_parent", padding: 18, flexDirection: "column", justifyContent: "space-between" }}>
          {words}
          <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 12 }}>
            {details && (
              <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 3, padding: 14, borderRadius: 18, backgroundColor: `${paper.card}e6` as Colour }}>
                {details.memory.freeGb !== null && <Line ink={ink} bold size={15} text={`${Math.round(details.memory.freeGb)} GB free on disk`} />}
                <Line ink={ink} lines={2} text={details.memory.working.length ? `Working: ${details.memory.working.join(", ")}` : "No agent is working"} />
              </FlexWidget>
            )}
            <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              {buttons}
            </FlexWidget>
          </FlexWidget>
        </FlexWidget>
      )}
    </OverlapWidget>
  );
}
