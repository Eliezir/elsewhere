import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useMotionPreset } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The white row used by every list on these screens; lifts subtly on hover (fast timing). */
export const ROW_CLASS =
  "ui-row rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] hover:border-[var(--state-row-border-hover)] hover:bg-[var(--state-row-hover)]";

/**
 * True until the first committed render in which `ready` was true (default: the first render).
 * Lists use it so rows stagger in on first load and stay put when a background refresh adds or
 * reorders rows. Pass `ready = false` while the list shows a skeleton instead of rows.
 */
export function useFirstLoad(ready = true): boolean {
  const done = useRef(false);
  useEffect(() => {
    if (ready) done.current = true;
  }, [ready]);
  return !done.current;
}

/**
 * One item of a list that staggers in on first load (30 ms apart, capped at 6). Items that appear
 * later fade in without the delay. Reduced motion: opacity only.
 */
export function StaggerItem({
  index,
  first,
  as = "li",
  className,
  children,
}: {
  index: number;
  first: boolean;
  as?: "li" | "div";
  className?: string;
  children: ReactNode;
}) {
  const preset = useMotionPreset();
  const variants = preset.staggerItem(first ? index : 0);
  const Tag = as === "li" ? motion.li : motion.div;
  return (
    <Tag {...variants} initial={first ? "hidden" : false} className={className}>
      {children}
    </Tag>
  );
}

/** Text that cross-fades when it changes (disk free, latency). Keeps its line box, so nothing jumps. */
export function SwapText({ value, className }: { value: string; className?: string }) {
  const preset = useMotionPreset();
  return (
    <span className={cn("inline-grid", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          className="col-start-1 row-start-1 truncate"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: preset.standard }}
          exit={{ opacity: 0, transition: preset.fast }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** A panel that opens and closes by animating its height (opacity only under reduced motion). */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const preset = useMotionPreset();
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="collapse"
          className={cn("overflow-hidden", className)}
          initial={preset.reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={preset.reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
          exit={preset.reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={preset.panel}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
