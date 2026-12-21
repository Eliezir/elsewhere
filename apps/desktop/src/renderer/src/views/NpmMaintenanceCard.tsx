import { useMutation, useQuery } from "@tanstack/react-query";
import type { NpmMaintenanceInput, NpmMaintenanceResult } from "@vmc/shared";
import { Button } from "@/components/controls";
import { formatBytes } from "@/lib/format";

function outcome(result: NpmMaintenanceResult): string {
  switch (result.status) {
    case "verified": {
      const less = Math.max(0, result.beforeBytes - result.remainingBytes);
      return less === 0
        ? "npm finished verifying. No reduction in measured cache size."
        : `npm finished verifying. The cache estimate is ${formatBytes(less)} lower; this is not Windows free space reclaimed.`;
    }
    case "completed-unmeasured": return "npm finished verifying, but the final cache size could not be checked.";
    case "cancelled": return "Cancelled. No maintenance started.";
    case "unverified": return "The result could not be verified. npm may have started. Check the cache before trying again.";
    case "unavailable": return "The cache could not be checked. No maintenance started.";
    case "blocked":
      switch (result.reason) {
        case "activity": return "A package process or open cache file was detected. No maintenance started.";
        case "empty": return "No standard npm download cache to verify.";
        case "inspection": return "The host did not allow a complete safety check. No maintenance started.";
        case "unsupported": return "A supported system installation of Node and npm was not found. No maintenance started.";
        case "unsafe": return "The standard cache path could not be verified. No maintenance started.";
        case "changed": return "The host or cache changed. Check it again before confirming.";
        case "expired": return "Confirmation expired. Start a new check.";
        case "limit": return "The cache check exceeded its limit. No maintenance started.";
        case "busy": return "Another Elsewhere maintenance check is in progress. Try again later.";
        case "disabled": return "Test maintenance is disabled.";
      }
  }
}

export function NpmMaintenanceCard({ input, available, refresh }: {
  input: NpmMaintenanceInput; available: boolean; refresh: () => Promise<void>;
}) {
  const enabled = useQuery({
    queryKey: ["npm-maintenance-enabled"],
    queryFn: () => window.api.npmMaintenanceEnabled(),
    staleTime: Infinity,
    retry: false,
    enabled: available,
  });
  const maintenance = useMutation({
    mutationFn: () => window.api.confirmNpmMaintenance(input),
    retry: false,
    onSuccess: async (result) => {
      if (result.status === "verified" || result.status === "completed-unmeasured" || result.status === "unverified") {
        await refresh().catch(() => undefined);
      }
    },
  });
  if (!available || enabled.data !== true) return null;
  return (
    <section className="mt-4 border-t border-[var(--hairline)] pt-3 text-xs" aria-label="Opt-in npm maintenance">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">npm maintenance · Test</h3>
        <Button className="!py-1" disabled={maintenance.isPending} onClick={() => maintenance.mutate()}>
          {maintenance.isPending ? "Checking or verifying…" : "Verify npm cache…"}
        </Button>
      </div>
      <p className="mt-1 text-[var(--text-secondary)]">
        This changes the npm download cache only after confirmation. Finish npm installs and related builds first. It may recover no space.
      </p>
      <div className="mt-2" aria-live="polite">
        {maintenance.data && !maintenance.isPending && outcome(maintenance.data)}
        {maintenance.isError && "The result is unknown. Check the cache before trying again."}
      </div>
    </section>
  );
}
