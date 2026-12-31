import { Input } from "./motion/input";
import { Slider } from "@base-ui/react/slider";
import { Switch } from "@base-ui/react/switch";
import { Check, LoaderCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";
import { SPRING_UI_PANEL, TRANSITION_FAST, TRANSITION_REDUCED, TRANSITION_STANDARD } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface SegmentedProps<T extends string> {
  id: string;
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ id, label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="no-drag flex gap-0.5 rounded-full border border-[var(--hairline)] bg-[var(--inset)] p-0.5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`relative cursor-default rounded-full px-3 py-1 text-[11px] outline-none transition-colors duration-200 ${selected ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {selected && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-full bg-[var(--accent)]/35"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export interface SwitchControlProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name (the switch has no visible label of its own). */
  label: string;
  disabled?: boolean;
  id?: string;
}

/** The bare switch, for the control slot of a `SettingsRow`. Colour on the fast timing, thumb on the panel spring. */
export function SwitchControl({ checked, onChange, label, disabled, id }: SwitchControlProps) {
  return (
    <Switch.Root
      id={id}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      aria-label={label}
      className="relative flex h-6 w-[42px] shrink-0 items-center cursor-default rounded-full bg-[var(--switch-off)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-fast)] focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-ring)_45%,transparent)] data-[checked]:bg-[var(--accent)] data-[disabled]:opacity-40"
    >
      {/* The thumb rides the panel spring; MotionConfig reducedMotion="user" makes it jump under reduced motion. */}
      <Switch.Thumb
        className="block size-5 rounded-full bg-white data-[checked]:bg-[var(--on-accent)] shadow-[0_1px_3px_oklch(0_0_0/0.45)]"
        render={<motion.span initial={false} animate={{ x: checked ? 20 : 2 }} transition={SPRING_UI_PANEL} />}
      />
    </Switch.Root>
  );
}

export function ToggleRow({ label, hint, checked, onChange, disabled }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <div>{label}</div>
        {hint && <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{hint}</div>}
      </div>
      <SwitchControl label={label} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

interface SliderRowProps {
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (value: number) => void;
}

export function SliderRow({ label, hint, value, min = 0, max = 100, unit = "%", onChange }: SliderRowProps) {
  return (
    <div className="py-2">
      <div className="flex items-baseline justify-between">
        <span>{label}</span>
        <span className="tabular-nums text-[var(--text-secondary)]">
          {value}
          {unit}
        </span>
      </div>
      {hint && <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{hint}</div>}
      <Slider.Root
        value={value}
        min={min}
        max={max}
        onValueChange={(next) => onChange(Array.isArray(next) ? (next[0] ?? value) : next)}
        className="mt-2.5"
      >
        <Slider.Control className="flex h-5 w-full items-center">
          <Slider.Track className="h-1.5 w-full rounded-full bg-[var(--inset)]">
            <Slider.Indicator className="rounded-full bg-[var(--accent)]" />
            <Slider.Thumb aria-label={label} className="size-[18px] rounded-full bg-white shadow-[0_1px_3px_oklch(0_0_0/0.45)] outline-none transition-shadow duration-200 hover:shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-ring)_25%,transparent)] focus-visible:shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-ring)_40%,transparent)]" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}

export const FIELD =
  "w-full rounded-2xl border border-[var(--hairline)] bg-[var(--inset)] px-3.5 py-2.5 caret-[var(--accent)] outline-none transition-[border-color,box-shadow] duration-200 hover:border-[var(--control-border)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-ring)_28%,transparent)]";

export function TextField(props: ComponentProps<typeof Input>) {
  return <Input {...props} classNames={{ label: "text-xs text-muted-foreground", field: "rounded-[10px] bg-card border-border" }} />;
}

export function SelectField({ label, children, ...props }: { label: string } & ComponentProps<"select">) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-[var(--text-secondary)]">{label}</span>
      <span className="relative block">
        <select {...props} className={`${FIELD} cursor-default appearance-none pr-9`}>
          {children}
        </select>
        <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]">
          ⌄
        </span>
      </span>
    </label>
  );
}

export type ButtonVariant = "primary" | "ghost" | "outline" | "danger";
export type ButtonSize = "sm" | "md";
export type ButtonState = "idle" | "loading" | "success";

export interface ButtonProps extends ComponentProps<"button"> {
  children?: ReactNode;
  /** primary: filled green. ghost (default): hairline border on a light tint. outline: hairline border on white. danger: filled red. */
  variant?: ButtonVariant;
  /** md (default) keeps the app's current padding; sm is the compact `text-xs` size. */
  size?: ButtonSize;
  /**
   * Feedback state. Pass it (usually `useAction().buttonState`) to opt in: the button then keeps its
   * width across states. loading: spinner + `loadingLabel`, aria-busy, clicks ignored (it stays
   * focusable). success: check + `successLabel` in the positive colour.
   */
  state?: ButtonState;
  /** Label while loading, for example "Sending…". Defaults to the children. */
  loadingLabel?: ReactNode;
  /** Short past-tense label on success, for example "Sent". Defaults to the children. */
  successLabel?: ReactNode;
  /** Leading icon for the default state (a lucide icon at size 14–16). */
  icon?: ReactNode;
}

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--state-primary-hover)] active:bg-[var(--state-primary-press)] disabled:bg-[var(--inset)] disabled:text-[var(--text-muted)]",
  danger:
    "bg-[var(--down)] text-[var(--on-down)] hover:bg-[var(--state-danger-hover)] disabled:bg-[var(--inset)] disabled:text-[var(--text-muted)]",
  ghost:
    "border border-[var(--hairline)] bg-white/5 hover:bg-[var(--state-subtle-hover)] active:bg-[var(--state-subtle-press)] disabled:text-[var(--text-muted)] disabled:hover:bg-white/5",
  outline:
    "border border-[var(--hairline)] bg-[var(--glass-strong)] text-[var(--text-primary)] hover:bg-[var(--state-subtle-hover)] active:bg-[var(--state-subtle-press)] disabled:text-[var(--text-muted)] disabled:hover:bg-[var(--glass-strong)]",
};

const BUTTON_SIZE: Record<ButtonSize, string> = {
  md: "gap-2 px-4 py-2",
  sm: "gap-1.5 px-3 py-1 text-xs",
};

const BUTTON_SUCCESS =
  "border-transparent !bg-[var(--status-positive-fill)] !text-[var(--status-positive-text)] hover:!bg-[var(--status-positive-fill)]";

/** One stacked layer of the label; all layers share a grid cell so the button keeps its widest width. */
function ButtonLayer({ active, children, reduce }: { active: boolean; children: ReactNode; reduce: boolean | null }) {
  return (
    <motion.span
      aria-hidden={active ? undefined : true}
      className="col-start-1 row-start-1 inline-flex items-center justify-center gap-[inherit] whitespace-nowrap"
      initial={false}
      animate={reduce ? { opacity: active ? 1 : 0 } : active ? { opacity: 1, filter: "blur(0px)" } : { opacity: 0, filter: "blur(2px)" }}
      // The blur melts one label into the next, so they read as one change and not two overlapping texts.
      transition={reduce ? TRANSITION_REDUCED : active ? TRANSITION_STANDARD : TRANSITION_FAST}
    >
      {children}
    </motion.span>
  );
}

export function Button({
  children,
  variant = "ghost",
  size = "md",
  state,
  loadingLabel,
  successLabel,
  icon,
  className,
  disabled,
  onClick,
  ...props
}: ButtonProps) {
  const reduce = useReducedMotion();
  const loading = state === "loading";
  const success = state === "success";
  const iconSize = size === "sm" ? 14 : 16;
  return (
    <button
      type="button"
      {...props}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading ? true : props["aria-disabled"]}
      data-state={state}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(
        "ui-pressable no-drag inline-flex items-center justify-center rounded-full font-medium outline-none disabled:cursor-not-allowed",
        BUTTON_SIZE[size],
        BUTTON_VARIANT[variant],
        loading && "cursor-progress",
        success && BUTTON_SUCCESS,
        className,
      )}
    >
      {state === undefined ? (
        <>
          {icon}
          {children}
        </>
      ) : (
        <span className="grid items-center justify-items-center gap-[inherit]">
          <ButtonLayer active={!loading && !success} reduce={reduce}>
            {icon}
            {children}
          </ButtonLayer>
          <ButtonLayer active={loading} reduce={reduce}>
            <LoaderCircle size={iconSize} className="shrink-0 animate-spin" aria-hidden="true" />
            {loadingLabel ?? children}
          </ButtonLayer>
          <ButtonLayer active={success} reduce={reduce}>
            <Check size={iconSize} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
            {successLabel ?? children}
          </ButtonLayer>
        </span>
      )}
    </button>
  );
}
