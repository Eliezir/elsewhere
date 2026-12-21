import { useHostName } from "@/lib/useHost";
import { Button } from "@/components/controls";
import { ResultLine } from "@/components/ui/ResultLine";
import { useAction } from "@/lib/useAction";
import { useSettings } from "@/lib/settings";

/** Map the bridge's "error string or null" into an action outcome. */
function terminalOutcome(fallback: string | null) {
  return (error: string | null) => (error ? { state: "error" as const, message: fallback ?? error } : undefined);
}

export function VmTerminalButton({ path = null, mode = "shell", label, disabled = false, className = "" }: { path?: string | null; mode?: "shell" | "claude"; label?: string; disabled?: boolean; className?: string }) {
  const [settings] = useSettings();
  const host = useHostName();
  const open = useAction(() => window.api.openVmTerminal({ target: { host: settings.host.trim(), user: settings.user.trim() }, path, mode }), {
    resolve: terminalOutcome("Couldn't open Terminal."),
    reject: () => "Couldn't open Terminal.",
  });

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <Button state={open.buttonState} loadingLabel="Opening…" successLabel="Opened" onClick={() => void open.run()} disabled={disabled} className="whitespace-nowrap !py-1.5">
        {label ?? `Open a terminal on ${host}`}
      </Button>
      {open.state === "error" && <ResultLine state="error" message={open.message} />}
    </span>
  );
}

export function MacTerminalButton({ path, label = "Open terminal here", className = "" }: { path: string; label?: string; className?: string }) {
  const open = useAction(() => window.api.openMacTerminal(path), {
    resolve: terminalOutcome(null),
    reject: () => "Couldn't open Terminal.",
  });

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <Button state={open.buttonState} loadingLabel="Opening…" successLabel="Opened" onClick={() => void open.run()} className="whitespace-nowrap !py-1.5">
        {label}
      </Button>
      {open.state === "error" && <ResultLine state="error" message={open.message} />}
    </span>
  );
}
