import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { SkeletonBar } from "@/components/ui";
import { ROW_CLASS, SwapText } from "@/components/projects/motion";
import { useMotionPreset } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A centred panel for the full controls behind a Home tile (power, PC mode, RGB, Lan Mouse,
 * connection). Springs in with the panel timing; the backdrop fades. Esc and the backdrop close it.
 */
export function Panel({ title, description, open, onClose, children }: {
  title: string;
  description?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const preset = useMotionPreset();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal keepMounted>
            <Dialog.Backdrop
              className="fixed inset-0 z-40 bg-[var(--scrim)]"
              render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: preset.standard }} exit={{ opacity: 0, transition: preset.fast }} />}
            />
            <Dialog.Popup
              className="fixed inset-0 z-50 m-auto flex h-fit max-h-[85vh] w-[min(520px,92vw)] flex-col gap-4 overflow-y-auto rounded-[20px] border border-[var(--hairline)] bg-[var(--color-background)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-panel)] outline-none"
              render={<motion.div {...preset.panelEnter} />}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Dialog.Title className="home-heading">{title}</Dialog.Title>
                  {description && <Dialog.Description className="mt-1 text-[13px] text-[var(--text-secondary)]">{description}</Dialog.Description>}
                </div>
                <Dialog.Close
                  aria-label="Close"
                  className="ui-pressable grid size-8 shrink-0 place-items-center rounded-full border border-[var(--hairline)] bg-[var(--glass-strong)] text-[var(--text-secondary)] hover:bg-[var(--state-subtle-hover)] hover:text-[var(--text-primary)]"
                >
                  <X size={16} aria-hidden />
                </Dialog.Close>
              </div>
              {children}
            </Dialog.Popup>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Figma 01 status tile: small label with icon, a value that cross-fades, one muted line. */
export function StatusTile({ icon, label, value, detail, loading, onClick, title, tour }: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  loading?: boolean;
  onClick: () => void;
  /** Tooltip / accessible hint for where the tile goes. */
  title: string;
  /** Its name in the guided tour. */
  tour?: string;
}) {
  return (
    <button
      type="button"
      data-tour={tour}
      onClick={onClick}
      title={title}
      className={cn(ROW_CLASS, "ui-pressable group flex min-w-0 flex-col items-start gap-1 px-4 py-3.5 text-left")}
    >
      <span className="flex w-full items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] [&_svg]:size-3.5">
        {icon}
        <span className="truncate">{label}</span>
        <ChevronRight size={14} aria-hidden className="ml-auto opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      {loading ? (
        <span className="flex w-full flex-col gap-2 py-1" aria-hidden>
          <SkeletonBar width="55%" height={15} />
          <SkeletonBar width="70%" height={9} />
        </span>
      ) : (
        <>
          <SwapText value={value} className="max-w-full text-[17px] font-semibold leading-tight text-[var(--text-primary)]" />
          <SwapText value={detail} className="max-w-full text-xs text-[var(--text-secondary)]" />
        </>
      )}
      {loading && <span className="sr-only">{label}: loading</span>}
    </button>
  );
}

/** Figma 01 shortcut: icon square, name, one-line hint, chevron. Opens the full controls. */
export function ShortcutTile({ icon, name, hint, onClick, tour, tone = "green" }: {
  icon: ReactNode;
  name: string;
  hint: string;
  onClick: () => void;
  tone?: "green" | "amber" | "blue";
  /** Its name in the guided tour. */
  tour?: string;
}) {
  const square = {
    green: "bg-[var(--color-muted)] text-[var(--accent)]",
    amber: "bg-[var(--status-warning-fill)] text-[var(--status-warning-text)]",
    blue: "bg-[var(--status-info-fill)] text-[var(--status-info-text)]",
  }[tone];
  return (
    <button
      type="button"
      data-tour={tour}
      onClick={onClick}
      className={cn(ROW_CLASS, "ui-pressable group grid min-h-[76px] min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left")}
    >
      <span aria-hidden className={cn("grid size-9 place-items-center rounded-[10px] [&_svg]:size-[18px]", square)}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{name}</span>
        <SwapText value={hint} className="block max-w-full text-xs text-[var(--text-secondary)]" />
      </span>
      <ChevronRight size={16} aria-hidden className="text-[var(--text-muted)] transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5" />
    </button>
  );
}
