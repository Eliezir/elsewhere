import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionProps {
  /** Heading, in the serif display face. */
  title: ReactNode;
  /** Keep the title for screen readers only, when a tab or breadcrumb already shows it. */
  titleHidden?: boolean;
  /** One line under the heading. */
  description?: ReactNode;
  /** Right side of the heading line: a badge, a button, a status pill. */
  action?: ReactNode;
  /** Heading level. Default 2. */
  level?: 2 | 3;
  /** The rows (`SettingsRow`), 8 px apart. Anything else stacks the same way. */
  children: ReactNode;
  className?: string;
  id?: string;
}

/**
 * A titled group in the one-column settings layout: heading (+ description and right action),
 * then a stack of white rows 8 px apart.
 */
export function Section({ title, titleHidden = false, description, action, level = 2, children, className, id }: SectionProps) {
  const headingId = useId();
  const Heading = level === 3 ? "h3" : "h2";
  if (titleHidden) {
    return (
      <section id={id} aria-labelledby={headingId} className={cn("flex flex-col gap-2", className)}>
        <Heading id={headingId} className="sr-only">{title}</Heading>
        {children}
      </section>
    );
  }
  return (
    <section id={id} aria-labelledby={headingId} className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {/* Inline font: index.css styles `.inset-content section h2` unlayered, which beats utilities. */}
          <Heading
            id={headingId}
            className="font-normal text-[var(--heading)]"
            style={{ font: `${level === 3 ? 17 : 20}px/1.2 Caprasimo, Georgia, serif` }}
          >
            {title}
          </Heading>
          {description ? <p className="mt-1 text-[13px] leading-snug text-[var(--text-secondary)]">{description}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

export interface SettingsRowProps {
  /** Leading icon (a lucide icon, size 16), shown in a small rounded square. */
  icon?: ReactNode;
  title: ReactNode;
  /** One line under the title; truncates with an ellipsis (full text in the tooltip when it is a string). */
  description?: ReactNode;
  /** Right side: a switch, button, badge or select. */
  control?: ReactNode;
  /** Extra content under the title column, for example a `ResultLine` or an inline form. */
  children?: ReactNode;
  /** Muted look for an unavailable row (the control should be disabled separately). */
  disabled?: boolean;
  className?: string;
  id?: string;
}

/**
 * One white row: optional icon square, title + one-line description on the left, control on the
 * right. The background lifts subtly on hover with the fast timing.
 */
export function SettingsRow({ icon, title, description, control, children, disabled, className, id }: SettingsRowProps) {
  return (
    <div
      id={id}
      data-disabled={disabled || undefined}
      className={cn(
        "ui-row grid min-h-16 items-center gap-x-3.5 gap-y-2.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 py-3",
        "hover:border-[var(--state-row-border-hover)] hover:bg-[var(--state-row-hover)]",
        icon ? "grid-cols-[auto_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]",
        disabled && "opacity-60",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-[9px] bg-[var(--inset)] text-[var(--accent)] [&_svg]:size-4">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-snug text-[var(--text-primary)]">{title}</div>
        {description ? (
          <div className="mt-0.5 truncate text-xs leading-snug text-[var(--text-secondary)]" title={typeof description === "string" ? description : undefined}>
            {description}
          </div>
        ) : null}
      </div>
      {control ? <div className="flex shrink-0 items-center justify-end gap-2">{control}</div> : <span />}
      {children ? <div className={cn("min-w-0", icon ? "col-span-2 col-start-2" : "col-span-2")}>{children}</div> : null}
    </div>
  );
}
