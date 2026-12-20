import { useHostName } from "@/lib/useHost";
import { useVmSnapshot } from "@/data/hooks";
import type { VmHealth } from "@/data/types";
import { useTailscaleStatus } from "@/lib/queries";
import { describe, healthOf, type Health } from "@/lib/status";

export interface ConnectionModel {
  health: Health;
  headline: string;
  selfName: string | null;
  dnsName: string | null;
  ip: string | null;
  latencyMs: number | null;
}

export interface OverviewModel {
  phase: "loading" | "ready";
  connection: ConnectionModel;
  vm: VmHealth | null;
}

export function useOverviewModel(): OverviewModel {
  const { data: status } = useTailscaleStatus();
  const snapshot = useVmSnapshot();

  const host = useHostName();
  const health = healthOf(status);
  const vm = snapshot.data;

  return {
    phase: status === undefined ? "loading" : "ready",
    connection: {
      health,
      headline: describe(status, host),
      selfName: status?.selfName ?? null,
      dnsName: status?.vm?.dnsName ?? null,
      ip: status?.vm?.ip ?? null,
      latencyMs: vm?.latencyMs ?? null,
    },
    vm: vm?.health ?? null,
  };
}
