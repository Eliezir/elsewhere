import { useQuery } from "@tanstack/react-query";
import { MAX_DEPENDENCY_PROJECTS, type ProjectDependencyScanInput } from "@vmc/shared";
import { Button } from "@/components/controls";
import { formatBytes } from "@/lib/format";

const skipLabels = {
  "outside-home": "Use a project folder inside the WSL Linux home.",
  "missing-project": "Project folder not found.",
  "not-package": "No package.json found at this root.",
  unsafe: "Could not verify this path or its contents.",
  limit: "Scan limit reached. No partial size is shown.",
  changed: "The folder changed during the scan.",
};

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
  return (
    <section className="mt-4 border-t border-[var(--hairline)] pt-3 text-xs" aria-label="Project dependencies">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Project dependencies</h3>
        <Button className="!py-1" disabled={!available || roots.length === 0 || scan.isFetching} onClick={() => void scan.refetch()}>
          {scan.isFetching ? "Checking…" : "Check node_modules"}
        </Button>
      </div>
      <p className="mt-1 text-[var(--text-secondary)]">
        Only checks projects listed under Settings → Connection → Repositories on the selected WSL host. Nothing is deleted.
      </p>
      {!available && <p>Select this PC in Elsewhere to check its projects.</p>}
      {roots.length === 0 && <p>Add project roots in Settings first, one path per line.</p>}
      {configured.length > roots.length && <p>Checks the first {MAX_DEPENDENCY_PROJECTS} configured roots. Reorder them in Settings to check others.</p>}
      <div className="mt-2 space-y-2" aria-live="polite">
        {available && scan.isError && !scan.isFetching && <p>Project check unavailable.</p>}
        {available && !scan.isFetching && scan.data?.status === "unavailable" && <p>{scan.data.message}</p>}
        {available && !scan.isFetching && !scan.isError && scan.data?.status === "ready" && (
          <>
            <p className="text-[var(--text-secondary)]">
              Checked {new Date(scan.dataUpdatedAt).toLocaleString()}. Estimates count allocated space, not recoverable space. A folder date or lockfile does not prove the dependencies are unused or rebuildable.
            </p>
            <ul className="space-y-2">
              {scan.data.rows.map((row) => (
                <li key={row.path} className="break-words">
                  <span className="font-medium">{row.path}</span>
                  <div className="text-[var(--text-secondary)]">
                    {row.state === "missing" && "No node_modules at this root."}
                    {row.state === "skipped" && skipLabels[row.reason]}
                    {row.state === "measured" && (
                      <>
                        {formatBytes(row.bytes)} · Folder modified {new Date(row.modifiedAtMs).toLocaleString()}.
                        {" "}{row.lockfiles.length ? `Found: ${row.lockfiles.join(", ")}.` : "No supported lockfile found at this root."}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
