import { AnimatePresence, motion, type HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";
import { EASE_OUT, useMotionPreset } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface CollapseProps extends Omit<HTMLMotionProps<"div">, "children" | "initial" | "animate" | "exit" | "transition"> {
  open: boolean;
  children: ReactNode;
}

/**
 * The one open/close animation for inline panels: the height opens on the panel spring and closes
 * in 150 ms, because closing is the app responding. Opacity only under reduced motion.
 */
export function Collapse({ open, children, className, ...props }: CollapseProps) {
  const { reduce, standard, panel } = useMotionPreset();
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          {...props}
          key="collapse"
          className={cn("overflow-hidden", className)}
          initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduce ? { opacity: 1, transition: standard } : { height: "auto", opacity: 1, transition: { height: panel, opacity: standard } }}
          exit={reduce ? { opacity: 0, transition: standard } : { height: 0, opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
