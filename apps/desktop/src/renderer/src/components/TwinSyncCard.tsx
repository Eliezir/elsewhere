import { useHostName } from "@/lib/useHost";
import { MoveRequestSchema } from "@vmc/shared";
import type { Worktree } from "@/data/types";
import { useTwinSync } from "@/data/hooks";
import { syncPlan } from "@/lib/sync";
import { useSettings } from "@/lib/settings";
import { Button } from "./controls";
import { ResultLine, SkeletonBar, useAction } from "@/components/ui";

interface TwinSyncCardProps {
  mac: Worktree;
  vm: Worktree;
  vmReachable: boolean;
  onSynced: () => void;
}

export function TwinSyncCard({ mac, vm, vmReachable, onSynced }: TwinSyncCardProps) {
  const host = useHostName();
  const [settings] = useSettings();
  const comparison = useTwinSync(mac, vm, vmReachable);

  const data = comparison.data;
  const plan = data?.ok ? syncPlan({ macOnly: data.macOnly, vmOnly: data.vmOnly, macModified: mac.modified, vmModified: vm.modified }, host) : null;
  const direction = plan?.kind === "mac-ahead" ? "to-vm" : plan?.kind === "vm-ahead" ? "to-mac" : null;

  const sync = useAction(
    async () => {
      if (direction === null || mac.branch === null) throw new Error("Nothing to sync.");
      const parsed = MoveRequestSchema.safeParse({
        direction,
        target: { host: settings.host.trim(), user: settings.user.trim() },
        repo: mac.repo,
        name: direction === "to-vm" ? vm.name : mac.name,
        branch: mac.branch,
        macPath: mac.path,
        vmPath: vm.path,
        includeEnv: false,
        removeSource: false,
      });
      if (!parsed.success) throw new Error("This worktree's name or branch has characters the sync can't handle safely.");
      const result = await window.api.startMove(parsed.data);
      onSynced();
      void comparison.refetch();
      return result;
    },
    {
      loadingMessage: direction === "to-vm" ? `Syncing to ${host}…` : "Syncing to the Mac…",
      resolve: (result) => (result.ok ? (result.note ?? "Synced.") : { state: "error", message: result.error ?? "The sync failed." }),
      reject: (error) => ({ state: "error", message: error instanceof Error && error.message ? error.message : "The sync couldn't start." }),
    },
  );
  const message = sync.state === "idle" || sync.state === "loading" ? null : sync.message ?? null;

  const tone = plan?.kind === "in-sync" ? "text-[var(--ok)]" : plan?.kind === "both-changed" ? "text-[var(--warn)]" : "text-[var(--text-primary)]";

  return (
    <div className="mt-3 flex shrink-0 items-center justify-between gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-3.5 py-2.5">
      <div className="min-w-0 text-xs leading-snug">
        {!vmReachable ? (
          <span className="text-[var(--text-secondary)]">Connect to {host} to compare the two copies.</span>
        ) : sync.busy ? (
          <ResultLine state="loading" message={sync.message} />
        ) : comparison.isPending || comparison.isFetching ? (
          <span className="flex items-center gap-2 text-[var(--text-secondary)]"><SkeletonBar width={14} height={14} radius={999} />Comparing the Mac and {host} copies…</span>
        ) : data && !data.ok ? (
          <span className="text-[var(--warn)]">{data.error}</span>
        ) : plan ? (
          <>
            {message ? <ResultLine state={sync.state} message={message} /> : <span className={tone}>{plan.message}</span>}
            {direction !== null && !message && ((direction === "to-vm" && mac.modified > 0) || (direction === "to-mac" && vm.modified > 0)) && (
              <span className="mt-0.5 block text-[var(--text-secondary)]">{`Unsaved changes are saved as a WIP commit on the ${direction === "to-vm" ? "Mac" : host} first.`}</span>
            )}
          </>
        ) : (
          <span className="text-[var(--text-secondary)]">Couldn't compare the two copies.</span>
        )}
      </div>
      {direction !== null && (!comparison.isFetching || sync.busy) && (
        <Button variant="primary" size="sm" state={sync.buttonState} loadingLabel="Syncing…" successLabel="Synced" onClick={() => void sync.run()} className="shrink-0">
          {direction === "to-vm" ? `Sync to ${host}` : "Sync to the Mac"}
        </Button>
      )}
    </div>
  );
}
