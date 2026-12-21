import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { presence, fadeRise } from "@/lib/motion";
import type { ActionState } from "@/lib/useAction";
import { cn } from "@/lib/utils";

export type ResultLineState = ActionState;

export interface ResultLineProps {
  /** idle hides the line. Usually `useAction().state`. */
  state: ResultLineState;
  /** The text. Nothing renders without it. Usually `useAction().message`. */
  message?: ReactNode;
  /** plain (default): icon + small text. filled: the same on a tinted pill (Figma 55, result under a row). */
  variant?: "plain" | "filled";
  className?: string;
  id?: string;
}

const TONE: Record<Exclude<ResultLineState, "idle">, { icon: typeof CircleCheck; text: string; fill: string }> = {
  loading: { icon: LoaderCircle, text: "text-[var(--text-secondary)]", fill: "bg-[var(--inset)]" },
  success: { icon: CircleCheck, text: "text-[var(--status-positive-text)]", fill: "bg-[var(--status-positive-fill)]" },
  warning: { icon: CircleAlert, text: "text-[var(--status-warning-text)]", fill: "bg-[var(--status-warning-fill)]" },
  error: { icon: CircleAlert, text: "text-[var(--status-error-text)]", fill: "bg-[var(--status-error-fill)]" },
};

/**
 * One line of small text under the control that caused an action, with a status icon.
 * Appears with the standard 200 ms fade + 4 px rise. The role="status" region stays mounted so
 * screen readers announce changes politely; an error line also carries role="alert".
 * Long messages wrap rather than truncate.
 */
export function ResultLine({ state, message, variant = "plain", className, id }: ResultLineProps) {
  const reduce = useReducedMotion();
  const visible = state !== "idle" && message !== undefined && message !== null && message !== "";
  const tone = state === "idle" ? null : TONE[state];
  const Icon = tone?.icon;
  return (
    <div role="status" aria-live="polite" id={id} className={cn("min-w-0", className)}>
      <AnimatePresence mode="wait" initial={false}>
        {visible && tone && Icon ? (
          <motion.p
            key={state}
            role={state === "error" ? "alert" : undefined}
            {...presence(fadeRise, reduce)}
            className={cn(
              "flex items-start gap-1.5 text-xs leading-relaxed",
              tone.text,
              variant === "filled" && cn("rounded-[10px] px-3 py-2", tone.fill),
            )}
          >
            <Icon size={14} aria-hidden="true" className={cn("mt-[3px] shrink-0", state === "loading" && "animate-spin")} />
            <span className="min-w-0">{message}</span>
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
