import { useQueryClient } from "@tanstack/react-query";
import { Button } from "./controls";
import { ResultLine } from "./ui/ResultLine";
import { useAction } from "@/lib/useAction";

/** Elsewhere checks the connection again at these points after opening the approval page. */
const RECHECK_MS = [6000, 12000, 20000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function ApproveSshButton({ url, className = "" }: { url: string; className?: string }) {
  const queryClient = useQueryClient();
  // When approval goes through, the parent stops rendering this button, so a run that is still
  // going after the last re-check means the approval hasn't landed yet.
  const approve = useAction(
    async () => {
      const opened = await window.api.openApproval(url);
      if (!opened) return false;
      let elapsed = 0;
      for (const at of RECHECK_MS) {
        await wait(at - elapsed);
        elapsed = at;
        void window.api.refreshLinkStatus();
        void queryClient.invalidateQueries({ queryKey: ["vm-snapshot"] });
      }
      return true;
    },
    {
      loadingMessage: "Approve in the browser. Elsewhere checks again for 20 seconds.",
      resolve: (opened: boolean) =>
        opened
          ? { state: "warning", message: "Still waiting for approval. Finish it in the browser, then try again." }
          : { state: "error", message: "Couldn't open the approval page." },
    },
  );

  return (
    <span className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${className}`}>
      <Button size="sm" variant="primary" state={approve.buttonState} loadingLabel="Waiting for approval…" onClick={() => void approve.run()} className="whitespace-nowrap">
        Approve SSH access
      </Button>
      {approve.state === "idle" ? (
        <span className="basis-full text-[11px] leading-snug text-[var(--text-muted)]">Approve in the browser. It stays valid for a while.</span>
      ) : (
        <ResultLine className="basis-full" state={approve.state} message={approve.message} />
      )}
    </span>
  );
}
