import { useQuery } from "@tanstack/react-query";
import { Wrench } from "lucide-react";
import type { NpmMaintenanceInput, NpmMaintenanceResult } from "@vmc/shared";
import { Button } from "@/components/controls";
import { ResultLine, SettingsRow, useAction } from "@/components/ui";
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

function tone(result: NpmMaintenanceResult): "success" | "warning" | "error" {
  switch (result.status) {
    case "verified":
    case "completed-unmeasured": return "success";
    case "unavailable": return "error";
    default: return "warning";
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
  const maintenance = useAction(
    async () => {
      const result = await window.api.confirmNpmMaintenance(input);
      if (result.status === "verified" || result.status === "completed-unmeasured" || result.status === "unverified") {
        await refresh().catch(() => undefined);
      }
      return result;
    },
    {
      loadingMessage: "Checking the npm cache, then verifying it after you confirm…",
      resultSuccessMs: null,
      resolve: (result) => ({ state: tone(result), message: outcome(result) }),
      reject: () => ({ state: "error", message: "The result is unknown. Check the cache before trying again." }),
    },
  );
  if (!available || enabled.data !== true) return null;
  return (
    <SettingsRow
      icon={<Wrench />}
      title="npm maintenance · Test"
      description="Changes the npm download cache only after confirmation. Finish npm installs and builds first. It may recover no space."
      control={
        <Button size="sm" variant="outline" state={maintenance.buttonState} loadingLabel="Checking…" successLabel="Done" onClick={() => void maintenance.run()}>
          Verify npm cache…
        </Button>
      }
    >
      {maintenance.state !== "idle" ? <ResultLine state={maintenance.state} message={maintenance.message} /> : null}
    </SettingsRow>
  );
}
