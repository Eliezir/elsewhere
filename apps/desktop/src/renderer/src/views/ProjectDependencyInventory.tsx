import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { MAX_DEPENDENCY_PROJECTS, type ProjectDependencyScanInput } from "@vmc/shared";
import { Button } from "@/components/controls";
import { ResultLine, Section, SettingsRow, useAction } from "@/components/ui";
import { Collapse } from "@/components/projects/motion";
import { formatBytes } from "@/lib/format";

const skipLabels = {
  "outside-home": "Use a project folder inside the WSL Linux home.",
  "missing-project": "Project folder not found.",
  "not-package": "No package.json found at this root.",
  unsafe: "Could not verify this path or its contents.",
  limit: "Scan limit reached. No partial size is shown.",
  changed: "The folder changed during the scan.",
};

/** node_modules sizes for the configured project roots. Read only: nothing is deleted. */
export function ProjectDependencyInventory({ target, profileId, configured, available }: {
  target: ProjectDependencyScanInput["target"]; profileId: string; configured: string[]; available: boolean;
}) {
  const roots = configured.slice(0, MAX_DEPENDENCY_PROJECTS);
  const scan = useQuery({
    queryKey: ["project-dependencies", profileId, target.host, target.user, ...roots],
    queryFn: () => window.api.scanProjectDependencies({ target, profileId, roots }),
    enabled: false,
    retry: false,
  });
  const check = useAction(
    async () => {
      const fresh = await scan.refetch();
      if (fresh.isError) throw new Error("Project check unavailable.");
      return fresh.data;
    },
    {
      loadingMessage: `Measuring node_modules in ${roots.length} ${roots.length === 1 ? "project" : "projects"}…`,
      resolve: (data) => (data?.status === "unavailable" ? { state: "error", message: data.message } : `Checked ${roots.length} ${roots.length === 1 ? "project" : "projects"}.`),
    },
  );
  const ready = available && !scan.isFetching && !scan.isError && scan.data?.status === "ready" ? scan.data : null;
  const note = !available ? "Select this PC in Elsewhere to check its projects."
    : roots.length === 0 ? "Add project roots in Settings first, one path per line."
    : configured.length > roots.length ? `Checks the first ${MAX_DEPENDENCY_PROJECTS} configured roots. Reorder them in Settings to check others.`
    : null;
  return (
    <Section level={3} title="Project dependencies" description="Only projects listed under Settings → Connection → Repositories on the selected WSL host. Nothing is deleted.">
      <SettingsRow
        icon={<Package />}
        title="node_modules"
        description={note ?? `${roots.length} configured ${roots.length === 1 ? "project" : "projects"}`}
        control={
          <Button size="sm" variant="outline" state={check.buttonState} loadingLabel="Checking…" successLabel="Checked" disabled={!available || roots.length === 0} onClick={() => void check.run()}>
            Check node_modules
          </Button>
        }
      >
        {check.state !== "idle" ? <ResultLine state={check.state} message={check.message} /> : null}
      </SettingsRow>
      <Collapse open={ready !== null}>
        {ready && (
          <div className="flex flex-col gap-2">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Checked {new Date(scan.dataUpdatedAt).toLocaleString()}. Estimates count allocated space, not recoverable space. A folder date or lockfile does not prove the dependencies are unused or rebuildable.
            </p>
            <ul className="divide-y divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4 text-xs">
              {ready.rows.map((row) => (
                <li key={row.path} className="flex items-start justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="break-words font-mono font-medium">{row.path}</div>
                    <div className="mt-0.5 text-[var(--text-secondary)]">
                      {row.state === "missing" && "No node_modules at this root."}
                      {row.state === "skipped" && skipLabels[row.reason]}
                      {row.state === "measured" && <>Folder modified {new Date(row.modifiedAtMs).toLocaleString()}. {row.lockfiles.length ? `Found: ${row.lockfiles.join(", ")}.` : "No supported lockfile found at this root."}</>}
                    </div>
                  </div>
                  {row.state === "measured" && <span className="shrink-0 font-semibold tabular-nums">{formatBytes(row.bytes)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Collapse>
    </Section>
  );
}
