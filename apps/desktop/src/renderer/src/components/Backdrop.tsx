import type { Place, SceneId } from "@vmc/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { useLinkStatus } from "@/data/hooks";
import { connectionState } from "@/lib/connection";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { useShowing } from "@/lib/theme";

const files = import.meta.glob<string>("../assets/scenery/*.webp", { eager: true, import: "default", query: "?url" });
/** "off" has the cabin's light out. "soft" is a tiny one without detail, for behind lists and text. */
export const pictureOf = (place: Place, kind: "on" | "off" | "soft" = "on"): string => files[`../assets/scenery/${place}${kind === "on" ? "" : `-${kind}`}.webp`] ?? "";
export const placeOf = (scene: SceneId): Place | null => (scene === "clear-light" || scene === "clear-dark" ? null : scene);

/** The place behind the whole window. Only Home shows it sharp. The cabin is the PC: its light is on while the PC answers. */
export function Backdrop({ sharp }: { sharp: boolean }) {
  const { scene, falling } = useShowing();
  const [settings] = useSettings();
  const reduce = useReducedMotion();
  const [still, setStill] = useState(false);
  const place = placeOf(scene);
  const state = connectionState(activeOf(settings), useLinkStatus());
  const dark = state === "asleep" || state === "offline";
  return (
    <>
      <div className="backdrop" aria-hidden>
        <AnimatePresence initial={false}>
          {place && (
            <motion.div key={place} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.12 : 0.9 }}>
              <img src={pictureOf(place, "soft")} alt="" />
              <img src={pictureOf(place)} alt="" data-shown={sharp} />
              <img src={pictureOf(place, "off")} alt="" data-shown={sharp && dark} />
            </motion.div>
          )}
        </AnimatePresence>
        {falling && sharp && !reduce && <div className={`falling falling-${falling}`} data-still={still || undefined}><i /><i /></div>}
      </div>
      {falling && sharp && !reduce && <button type="button" className="still no-drag" aria-pressed={still} onClick={() => setStill(!still)}>{`Pause the ${falling}`}</button>}
    </>
  );
}
