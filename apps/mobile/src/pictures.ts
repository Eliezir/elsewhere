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

/** For the widget and the notification. Each place, with the cabin's light on and off. */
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

/** Null in Clear, which has none. */
export const pictureOf = (scene: SceneId, lit: boolean): number | null => (scene === "clear-light" || scene === "clear-dark" ? null : pictures[scene][lit ? 0 : 1]);
