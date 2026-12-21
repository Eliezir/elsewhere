import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SkeletonBarProps {
  /** CSS width, for example 120 or "60%". Default "100%". */
  width?: number | string;
  /** CSS height. Default 11. */
  height?: number | string;
  /** CSS border radius. Default 6. */
  radius?: number | string;
  className?: string;
  style?: CSSProperties;
}

/** A placeholder bar. Pulses opacity 100% → 55% over 1.4 s; static under reduced motion. */
export function SkeletonBar({ width = "100%", height = 11, radius = 6, className, style }: SkeletonBarProps) {
  return <span aria-hidden="true" className={cn("ui-skeleton block shrink-0", className)} style={{ width, height, borderRadius: radius, ...style }} />;
}

export interface SkeletonRowProps {
  /** Show the leading icon square. Default true. */
  icon?: boolean;
  /** Text lines on the left: 1 (title) or 2 (title + description). Default 2. */
  lines?: 1 | 2;
  /** Show a control placeholder on the right. Default "button". */
  control?: "button" | "switch" | "none";
  className?: string;
}

/** A placeholder in the shape of a `SettingsRow`. */
export function SkeletonRow({ icon = true, lines = 2, control = "button", className }: SkeletonRowProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex min-h-16 items-center gap-3.5 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 py-3", className)}
    >
      {icon ? <SkeletonBar width={32} height={32} radius={9} /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <SkeletonBar width="38%" height={11} />
        {lines === 2 ? <SkeletonBar width="64%" height={9} /> : null}
      </div>
      {control === "button" ? <SkeletonBar width={96} height={32} radius={10} /> : null}
      {control === "switch" ? <SkeletonBar width={42} height={24} radius={999} /> : null}
    </div>
  );
}

export interface SkeletonGroupProps {
  /** Announced to screen readers while the placeholders show. Default "Loading…". */
  label?: string;
  className?: string;
  children: ReactNode;
}

/** Wraps placeholders in a busy status region with a screen-reader label. */
export function SkeletonGroup({ label = "Loading…", className, children }: SkeletonGroupProps) {
  return (
    <div role="status" aria-busy="true" className={cn("flex flex-col gap-2", className)}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
