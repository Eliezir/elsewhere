import { useHostName } from "@/lib/useHost";
import { SwapText } from "@/components/projects/motion";
import { ConnectTailscaleButton } from "./ConnectTailscaleButton";
import { VmTerminalButton } from "./TerminalButtons";
import type { OverviewModel } from "@/views/overview/model";

/** Connection details (Home → SSH connection): status, this Mac, the host's address, and the fixes. */
export function ConnectionAccordion({ model }: { model: OverviewModel }) {
  const host = useHostName();
  const { connection } = model;
  const lines = [
    { name: "Status", detail: connection.headline },
    { name: "This Mac", detail: connection.selfName ?? "unknown" },
    { name: `${host} address`, detail: connection.dnsName ?? "not found" },
    { name: "Tailscale IP", detail: connection.ip ?? "—" },
    { name: "Latency", detail: connection.latencyMs != null ? `${connection.latencyMs} ms` : "—" },
  ];
  return (
    <section aria-label="Connection" className="flex flex-col gap-3">
      <dl className="divide-y divide-[var(--hairline)] rounded-[14px] border border-[var(--hairline)] bg-[var(--glass-strong)] px-4">
        {lines.map((line) => (
          <div key={line.name} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
            <dt className="shrink-0 text-[var(--text-secondary)]">{line.name}</dt>
            <dd className="min-w-0 text-right font-medium">
              <SwapText value={line.detail} className="max-w-full" />
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-start gap-2">
        <ConnectTailscaleButton />
        {connection.health === "ok" && <VmTerminalButton label={`Open a ${host} terminal`} />}
      </div>
    </section>
  );
}
