import { useTailscaleControl } from "@/lib/tailscale";
import { ResultLine } from "@/components/ui";
import { Button } from "./controls";

export function ConnectTailscaleButton({ className = "", compact = false, bare = false }: { className?: string; compact?: boolean; bare?: boolean }) {
  const { connected, needsLogin, busy, message, connect } = useTailscaleControl();
  if (connected) return null;

  const label = needsLogin ? "Sign in to Tailscale" : "Connect Tailscale";
  return (
    <span className={`${compact ? "relative inline-flex" : "flex flex-wrap items-center gap-x-3 gap-y-1.5"} ${className}`}>
      {bare ? (
        <button
          type="button"
          onClick={connect}
          disabled={busy}
          aria-busy={busy || undefined}
          className="ui-pressable no-drag cursor-default whitespace-nowrap rounded-full px-2 py-0.5 text-xs text-[var(--accent)] outline-none hover:bg-[var(--state-subtle-hover)] disabled:text-[var(--text-muted)]"
        >
          {busy ? "Connecting…" : label}
        </button>
      ) : (
        <Button size="sm" variant="outline" state={busy ? "loading" : "idle"} loadingLabel="Connecting…" onClick={connect}>
          {label}
        </Button>
      )}
      {message && (
        compact ? (
          <span className="absolute right-0 top-full z-20 mt-2 w-64 rounded-xl border border-[var(--hairline)] bg-[var(--glass-strong)] p-2.5 shadow-lg">
            <ResultLine state="warning" message={message} />
          </span>
        ) : (
          <ResultLine className="basis-full" state="warning" message={message} />
        )
      )}
    </span>
  );
}
