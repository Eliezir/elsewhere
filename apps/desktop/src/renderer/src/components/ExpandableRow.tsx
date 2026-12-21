import { ChevronDown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/controls";
import { Collapse } from "@/components/ui/Collapse";
import { SettingsRow } from "@/components/ui/Section";
import { useToast } from "@/components/ui/Toast";
import { TRANSITION_STANDARD } from "@/lib/motion";
import { useAction, type ActionOptions, type ActionOutcome, type UseActionResult } from "@/lib/useAction";
import { cn } from "@/lib/utils";

export interface ExpandableRowProps {
  icon?: ReactNode;
  title: ReactNode;
  /** The one-line current status. */
  description?: ReactNode;
  /** Label of the button that opens the panel, for example "View modes". */
  actionLabel: string;
  /** Extra controls before the button (a switch, a badge). */
  control?: ReactNode;
  /** Always shown under the title, outside the panel (for example the ResultLine of `control`). */
  footer?: ReactNode;
  /** The full content, shown under the row when open. */
  children: ReactNode;
  defaultOpen?: boolean;
  id?: string;
}

/**
 * A settings row whose button expands the full feature content inline under it. The panel
 * grows on the panel spring (opacity only under reduced motion) and the chevron turns.
 */
export function ExpandableRow({ icon, title, description, actionLabel, control, footer, children, defaultOpen = false, id }: ExpandableRowProps) {
  const [open, setOpen] = useState(defaultOpen);
  const reduce = useReducedMotion();
  const panelId = useId();
  return (
    <SettingsRow
      id={id}
      // No grid gap: it would leave space under a closed row. The footer and panel bring their own.
      className="gap-y-0"
      icon={icon}
      title={title}
      description={description}
      control={
        <>
          {control}
          <Button variant="outline" size="sm" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
            {actionLabel}
            <motion.span
              aria-hidden="true"
              className="inline-flex"
              initial={false}
              animate={{ rotate: open ? 180 : 0 }}
              transition={reduce ? { duration: 0 } : TRANSITION_STANDARD}
            >
              <ChevronDown size={14} />
            </motion.span>
          </Button>
        </>
      }
    >
      <div>
        {footer ? <div className="mt-2.5">{footer}</div> : null}
        <Collapse open={open} id={panelId} role="region" aria-label={typeof title === "string" ? title : actionLabel}>
          <div className="mt-3.5 border-t border-[var(--hairline)] pb-1 pt-3.5">{children}</div>
        </Collapse>
      </div>
    </SettingsRow>
  );
}

export type BadgeTone = "positive" | "warning" | "error" | "neutral";

const BADGE: Record<BadgeTone, string> = {
  positive: "bg-[var(--status-positive-fill)] text-[var(--status-positive-text)]",
  warning: "bg-[var(--status-warning-fill)] text-[var(--status-warning-text)]",
  error: "bg-[var(--status-error-fill)] text-[var(--status-error-text)]",
  neutral: "bg-[var(--inset)] text-[var(--text-secondary)]",
};

/** A small tinted status pill ("Connected", "Paired"). */
export function StatusBadge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-[8px] px-2.5 py-1 text-xs font-semibold", BADGE[tone], className)}>
      {children}
    </span>
  );
}

/** A small heading inside an expanded panel. */
export function PanelHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">{children}</h3>
      {action}
    </div>
  );
}

function outcomeOf<R>(options: ActionOptions<R>, value: R): ActionOutcome {
  const mapped = options.resolve?.(value);
  if (typeof mapped === "string") return { state: "success", message: mapped };
  if (mapped) return mapped;
  const success = options.successMessage;
  return { state: "success", message: typeof success === "function" ? success(value) : success };
}

/**
 * `useAction` for work that can outlive its panel (a row collapsed, a tab switched). While the
 * component is mounted the result shows in its ResultLine as usual; if it settles after unmount,
 * the same outcome is shown as a toast titled `toastTitle`.
 */
export function useBackgroundAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  options: ActionOptions<R> & { toastTitle: string },
): UseActionResult<A, R> {
  const toast = useToast();
  const mounted = useRef(true);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useAction(async (...args: A) => {
    try {
      const value = await fn(...args);
      if (!mounted.current) {
        const outcome = outcomeOf(optionsRef.current, value);
        toast.show({ tone: outcome.state, title: optionsRef.current.toastTitle, description: outcome.message });
      }
      return value;
    } catch (error) {
      if (!mounted.current) {
        const mapped = optionsRef.current.reject?.(error);
        const message = typeof mapped === "string" ? mapped : mapped ? mapped.message : error instanceof Error ? error.message : undefined;
        toast.error(optionsRef.current.toastTitle, { description: message });
      }
      throw error;
    }
  }, options);
}
