import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HOLD_MS, panelEnter, presence } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastOptions {
  tone?: ToastTone;
  title: ReactNode;
  description?: ReactNode;
  /** One button inside the toast, for example "Open Cleanup". Clicking it also dismisses the toast. */
  action?: { label: string; onClick: () => void };
  /**
   * Milliseconds before it hides. Default: 4000 for success and info; errors and warnings stay
   * until dismissed. `null` keeps any tone until dismissed.
   */
  duration?: number | null;
}

export interface ToastApi {
  /** Show a toast, replacing the current one (one at a time). Returns its id. */
  show: (options: ToastOptions) => number;
  success: (title: ReactNode, options?: Omit<ToastOptions, "title" | "tone">) => number;
  error: (title: ReactNode, options?: Omit<ToastOptions, "title" | "tone">) => number;
  warning: (title: ReactNode, options?: Omit<ToastOptions, "title" | "tone">) => number;
  info: (title: ReactNode, options?: Omit<ToastOptions, "title" | "tone">) => number;
  /** Hide the toast with this id, or whatever toast is showing. */
  dismiss: (id?: number) => void;
}

interface ToastItem extends ToastOptions {
  id: number;
  tone: ToastTone;
}

const noop: ToastApi = {
  show: () => 0,
  success: () => 0,
  error: () => 0,
  warning: () => 0,
  info: () => 0,
  dismiss: () => undefined,
};

const ToastContext = createContext<ToastApi>(noop);

/** Toasts for work that finishes when the user may have left the control (background actions). */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const TONE: Record<ToastTone, { icon: typeof CircleCheck; color: string }> = {
  success: { icon: CircleCheck, color: "text-[var(--status-positive-text)] bg-[var(--status-positive-fill)]" },
  error: { icon: CircleAlert, color: "text-[var(--status-error-text)] bg-[var(--status-error-fill)]" },
  warning: { icon: CircleAlert, color: "text-[var(--status-warning-text)] bg-[var(--status-warning-fill)]" },
  info: { icon: Info, color: "text-[var(--text-secondary)] bg-[var(--inset)]" },
};

function defaultDuration(tone: ToastTone): number | null {
  return tone === "success" || tone === "info" ? HOLD_MS.toastSuccess : null;
}

/** Bottom-right toast host. Mount once near the root (App.tsx does). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id?: number) => {
    setToast((current) => (current && (id === undefined || current.id === id) ? null : current));
  }, []);

  const api = useMemo<ToastApi>(() => {
    const show = (options: ToastOptions) => {
      const id = nextId.current++;
      setToast({ ...options, id, tone: options.tone ?? "info" });
      return id;
    };
    const tone = (t: ToastTone) => (title: ReactNode, options?: Omit<ToastOptions, "title" | "tone">) => show({ ...options, title, tone: t });
    return { show, success: tone("success"), error: tone("error"), warning: tone("warning"), info: tone("info"), dismiss };
  }, [dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-5 right-5 z-[1000] flex w-[min(380px,calc(100vw-40px))] flex-col items-end">
        <AnimatePresence mode="popLayout" initial={false}>
          {toast ? <ToastCard key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} /> : null}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const reduce = useReducedMotion();
  const duration = toast.duration === undefined ? defaultDuration(toast.tone) : toast.duration;
  const remaining = useRef(duration ?? 0);
  const startedAt = useRef(0);
  const [paused, setPaused] = useState(() => document.hidden || !document.hasFocus());
  const hovered = useRef(false);
  const focused = useRef(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  // Count down only while the window is in front and the toast is neither hovered nor focused; resume with the time that was left.
  useEffect(() => {
    if (duration === null || paused) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => dismissRef.current(), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    };
  }, [duration, paused]);

  const sync = useCallback(() => {
    setPaused(hovered.current || focused.current || document.hidden || !document.hasFocus());
  }, []);
  useEffect(() => {
    window.addEventListener("focus", sync);
    window.addEventListener("blur", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [sync]);
  const { icon: Icon, color } = TONE[toast.tone];
  const isError = toast.tone === "error";

  return (
    <motion.div
      role={isError ? "alert" : undefined}
      {...presence(panelEnter, reduce)}
      onPointerEnter={() => {
        hovered.current = true;
        sync();
      }}
      onPointerLeave={() => {
        hovered.current = false;
        sync();
      }}
      onFocus={() => {
        focused.current = true;
        sync();
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        focused.current = false;
        sync();
      }}
      className="no-drag pointer-events-auto flex w-full items-start gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] p-3.5 pr-2.5 text-[var(--text-primary)] shadow-[0_18px_40px_-22px_#10392f80,0_2px_6px_-2px_#10392f26]"
    >
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-[9px]", color)}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="text-[13px] font-semibold leading-snug">{toast.title}</div>
        {toast.description ? <div className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">{toast.description}</div> : null}
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss();
            }}
            className="ui-pressable mt-2 rounded-lg px-0 text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="ui-pressable grid size-7 shrink-0 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--state-subtle-hover)] hover:text-[var(--text-primary)]"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </motion.div>
  );
}
