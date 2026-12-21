// Motion tokens for the shared UI primitives (components/ui, Button in controls.tsx).
// The CSS custom properties in index.css (--dur-*, --ease-*) carry the same values.
//
//   fast      120 ms ease-out        hover colour / background
//   press      80 ms, scale 0.97     pressed buttons and rows
//   standard  200 ms (0.22,1,0.36,1) result lines appearing, state changes
//   panel     spring 380 / 32        tabs indicator, sidebar, toast, popover, switch thumb
//   stagger    30 ms, capped at 6 items
//   reduced   opacity only, 120 ms (nothing moves or scales)

import { useReducedMotion, type Transition, type Variants } from "motion/react";

/** Durations in seconds, as motion/react expects. */
export const DURATION = { fast: 0.12, press: 0.08, standard: 0.2, reduced: 0.12 } as const;
/** Durations in milliseconds, for timers and CSS-in-JS. */
export const DURATION_MS = { fast: 120, press: 80, standard: 200, reduced: 120 } as const;

/** How long feedback stays on screen, in milliseconds. */
export const HOLD_MS = {
  /** A button's success look ("Sent") before it returns to its default. */
  buttonSuccess: 1600,
  /** A success result line before it hides. Errors and warnings stay. */
  resultSuccess: 6000,
  /** A success toast before it hides. Error toasts stay until dismissed. */
  toastSuccess: 4000,
} as const;

export const EASE_FAST = [0, 0, 0.58, 1] as const;
export const EASE_STANDARD = [0.22, 1, 0.36, 1] as const;

export const PRESS_SCALE = 0.97;
export const STAGGER_S = 0.03;
export const STAGGER_CAP = 6;

export const TRANSITION_FAST: Transition = { duration: DURATION.fast, ease: EASE_FAST };
export const TRANSITION_PRESS: Transition = { duration: DURATION.press, ease: EASE_FAST };
export const TRANSITION_STANDARD: Transition = { duration: DURATION.standard, ease: EASE_STANDARD };
export const SPRING_UI_PANEL: Transition = { type: "spring", stiffness: 380, damping: 32 };
export const TRANSITION_REDUCED: Transition = { duration: DURATION.reduced, ease: "linear" };

/** Delay for the item at `index` in a staggered list: 30 ms apart, capped at 6 items. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), STAGGER_CAP) * STAGGER_S;
}

/** A result line or inline status: fade + 4 px rise on the standard timing. */
export const fadeRise: Variants = {
  hidden: { opacity: 0, y: 4 },
  shown: { opacity: 1, y: 0, transition: TRANSITION_STANDARD },
  exit: { opacity: 0, y: -2, transition: TRANSITION_FAST },
};

/** A floating panel (toast, popover): spring in from below. */
export const panelEnter: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  shown: { opacity: 1, y: 0, scale: 1, transition: SPRING_UI_PANEL },
  exit: { opacity: 0, y: 8, scale: 0.98, transition: TRANSITION_FAST },
};

/** Content trading places inside a control (button label, icon). */
export const swap: Variants = {
  hidden: { opacity: 0, y: 4 },
  shown: { opacity: 1, y: 0, transition: TRANSITION_STANDARD },
  exit: { opacity: 0, y: -4, transition: TRANSITION_FAST },
};

/** Reduced motion: every variant becomes an opacity fade of 120 ms. */
export const reducedFade: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: TRANSITION_REDUCED },
  exit: { opacity: 0, transition: TRANSITION_REDUCED },
};

/** Spread onto a motion element: `<motion.div {...presence(fadeRise, reduce)} />`. */
export function presence(variants: Variants, reduce: boolean | null | undefined) {
  return { variants: reduce ? reducedFade : variants, initial: "hidden", animate: "shown", exit: "exit" } as const;
}

export interface MotionPreset {
  reduce: boolean;
  fast: Transition;
  standard: Transition;
  panel: Transition;
  fadeRise: ReturnType<typeof presence>;
  panelEnter: ReturnType<typeof presence>;
  swap: ReturnType<typeof presence>;
  /** Variants for item `index` of a staggered list (30 ms apart, capped at 6). */
  staggerItem: (index: number) => ReturnType<typeof presence>;
}

/** The shared presets, switched to opacity-only 120 ms fades under reduced motion. */
export function motionPreset(reduce: boolean | null | undefined): MotionPreset {
  const r = Boolean(reduce);
  return {
    reduce: r,
    fast: r ? TRANSITION_REDUCED : TRANSITION_FAST,
    standard: r ? TRANSITION_REDUCED : TRANSITION_STANDARD,
    panel: r ? TRANSITION_REDUCED : SPRING_UI_PANEL,
    fadeRise: presence(fadeRise, r),
    panelEnter: presence(panelEnter, r),
    swap: presence(swap, r),
    staggerItem: (index) =>
      r
        ? presence(reducedFade, true)
        : presence(
            { ...fadeRise, shown: { opacity: 1, y: 0, transition: { ...TRANSITION_STANDARD, delay: staggerDelay(index) } } },
            false,
          ),
  };
}

/** `motionPreset` bound to the user's reduced-motion setting. */
export function useMotionPreset(): MotionPreset {
  return motionPreset(useReducedMotion());
}
