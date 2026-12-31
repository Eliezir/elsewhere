import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { motion, useReducedMotion } from "motion/react";
import { useId, type ReactNode } from "react";
import { TRANSITION_FAST, TRANSITION_REDUCED, TRANSITION_STANDARD } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface CheckboxProps {
  /** Visible label; also the accessible name. */
  label: ReactNode;
  /** Second line under the label (linked with aria-describedby). */
  hint?: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  /** Mixed state: shows a dash. */
  indeterminate?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  value?: string;
  id?: string;
  className?: string;
}

/**
 * base-ui Checkbox with a check that draws in on the standard timing (opacity only under
 * reduced motion). Uses the global focus ring, like the switch.
 */
export function Checkbox({ label, hint, checked, defaultChecked, indeterminate, onCheckedChange, disabled, name, value, id, className }: CheckboxProps) {
  const reduce = useReducedMotion();
  const hintId = useId();
  const draw = reduce ? TRANSITION_REDUCED : TRANSITION_STANDARD;
  return (
    <label className={cn("group flex items-start gap-2.5 py-1.5", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer", className)}>
      <BaseCheckbox.Root
        id={id}
        name={name}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        indeterminate={indeterminate}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange?.(next)}
        aria-describedby={hint ? hintId : undefined}
        className={cn(
          "ui-pressable mt-px grid size-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] border-[var(--control-border)] bg-[var(--glass-strong)] text-[var(--on-accent)] outline-none",
          "group-hover:border-[var(--accent)] data-[checked]:border-[var(--accent)] data-[checked]:bg-[var(--accent)] data-[indeterminate]:border-[var(--accent)] data-[indeterminate]:bg-[var(--accent)]",
        )}
      >
        <BaseCheckbox.Indicator
          keepMounted
          render={(props, state) => (
            <span {...props} className="grid size-full place-items-center">
              <svg viewBox="0 0 16 16" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <motion.path
                  d="M3.5 8.5 6.5 11.5 12.5 4.5"
                  initial={false}
                  animate={state.checked && !state.indeterminate ? { pathLength: 1, opacity: 1 } : { pathLength: reduce ? 1 : 0, opacity: 0 }}
                  transition={state.checked ? draw : reduce ? TRANSITION_REDUCED : TRANSITION_FAST}
                />
                <motion.path
                  d="M4 8h8"
                  initial={false}
                  animate={state.indeterminate ? { pathLength: 1, opacity: 1 } : { pathLength: reduce ? 1 : 0, opacity: 0 }}
                  transition={state.indeterminate ? draw : reduce ? TRANSITION_REDUCED : TRANSITION_FAST}
                />
              </svg>
            </span>
          )}
        />
      </BaseCheckbox.Root>
      <span className="min-w-0">
        <span className="block text-sm leading-snug text-[var(--text-primary)]">{label}</span>
        {hint ? (
          <span id={hintId} className="mt-0.5 block text-xs leading-relaxed text-[var(--text-secondary)]">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}
