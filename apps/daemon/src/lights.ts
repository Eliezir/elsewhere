import type { PhoneLights } from "@vmc/shared/phone";
import type { RgbAction } from "@vmc/shared/rgb";
import { parsePhoneLights, phoneLightsScript } from "../../desktop/src/main/services/rgbPhoneKey";

/** Elsewhere on Windows owns the lights. This only passes the request on, and says why when it can't. */
export function createLights(run: (script: string) => Promise<string>) {
  return async (action?: RgbAction): Promise<PhoneLights> => {
    const reply = parsePhoneLights(await run(phoneLightsScript(action ?? "status")));
    if (!("lights" in reply)) return { state: reply.code, last: null };
    const { setUp, work, last } = reply.lights;
    return { state: !setUp ? "not-set-up" : !work ? "held" : reply.code === 409 ? "failed" : "ready", last };
  };
}
