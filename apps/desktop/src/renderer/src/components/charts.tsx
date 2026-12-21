import { motion, useReducedMotion } from "motion/react";
import { EASE_STANDARD } from "@/lib/motion";

export function BigNumber({ value, unit, tone }: { value: string; unit?: string; tone?: "warn" }) {
  return (
    <div className={`text-[44px] font-medium leading-none tracking-tight ${tone === "warn" ? "text-[var(--warn)]" : ""}`}>
      {value}
      {unit && <span className="ml-1 text-xl text-[var(--text-secondary)]">{unit}</span>}
    </div>
  );
}

/**
 * A thin bar. Fills from empty on first appearance, then glides to new values (standard timing);
 * jumps under reduced motion. `track` sets the empty part's colour (light pages vs the dark card).
 */
export function Meter({ value, color = "var(--accent)", track = "var(--inset)", height = 6, label }: {
  value: number;
  color?: string;
  track?: string;
  height?: number;
  /** Accessible name; without it the bar is decorative. */
  label?: string;
}) {
  const reduce = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      className="overflow-hidden rounded-full"
      style={{ background: track, height }}
      {...(label ? { role: "meter", "aria-label": label, "aria-valuenow": Math.round(clamped), "aria-valuemin": 0, "aria-valuemax": 100 } : { "aria-hidden": true })}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={reduce ? { duration: 0 } : { duration: 0.6, ease: EASE_STANDARD }}
      />
    </div>
  );
}

export function AreaChart({ values, color = "var(--ok)" }: { values: readonly number[]; color?: string }) {
  const max = Math.max(...values, 1);
  const step = 100 / (values.length - 1);
  const points = values.map((value, i) => `${(i * step).toFixed(2)},${(38 - (value / max) * 34).toFixed(2)}`);
  const line = `M${points.join(" L")}`;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-full w-full" role="img" aria-label="Load over the last 12 hours">
      <title>Load over the last 12 hours</title>
      {[10, 20, 30].map((y) => (
        <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.08" vectorEffect="non-scaling-stroke" />
      ))}
      <motion.path d={`${line} L100,40 L0,40 Z`} fill={color} fillOpacity="0.16" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: "easeOut" }}
      />
    </svg>
  );
}
