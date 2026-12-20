import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PcPresence, PcPresenceStatus } from "@vmc/shared";
import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-presence"];
const LABELS: Record<PcPresence, string> = { home: "Home", away: "Away", unknown: "Unknown" };
type Decision = "enable" | "disable" | { state: PcPresence | null };

export function PcPresenceCard({ index }: { index: number }) {
  const cache = useQueryClient();
  const [copied, setCopied] = useState(false);
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getPcPresence(), refetchInterval: 5_000, retry: false });
  const change = useMutation({
    mutationFn: async (decision: Decision): Promise<PcPresenceStatus> => (
      decision === "enable" ? window.api.enablePcPresence()
        : decision === "disable" ? window.api.disablePcPresence()
          : window.api.setManualPcPresence(decision.state)
    ),
    onSuccess: (state) => {
      cache.setQueryData(KEY, state);
      void cache.invalidateQueries({ queryKey: KEY });
      setCopied(false);
    },
  });
  const state = query.isError ? undefined : query.data;
  const ready = state?.status === "ready" ? state : null;
  const enabled = ready?.phoneStatus === "enabled";
  const unavailable = ready?.phoneStatus === "unavailable";
  const busy = change.isPending;
  const isReady = ready !== null && !busy;

  return (
    <Tile className="col-span-6" index={index} title="Home / Away on this PC"
      action={<Pill>{isReady ? LABELS[ready.presence] : "Unknown"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Phone reports are optional. Elsewhere keeps only the current state, not your address or location history.
        Missing reports show Unknown. This does not enable sleep.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Set manual presence">
        {(["home", "away", "unknown"] as const).map((value) => (
          <Button key={value} disabled={!isReady} aria-pressed={ready?.source === "manual" && ready.presence === value}
            onClick={() => change.mutate({ state: value })}>{LABELS[value]}</Button>
        ))}
        <Button disabled={!isReady || ready.source !== "manual"}
          onClick={() => change.mutate({ state: null })}>Clear manual override</Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Phone reports">
        {!enabled && !unavailable && <Button disabled={!isReady}
          onClick={() => change.mutate("enable")}>Enable phone reports</Button>}
        {(enabled || unavailable) && <Button disabled={!isReady}
          onClick={() => change.mutate("disable")}>Turn off and revoke key</Button>}
        {enabled && <Button disabled={busy} onClick={() => {
          void window.api.copyPcPresenceKey().then(setCopied).catch(() => setCopied(false));
        }}>Copy pairing key</Button>}
      </div>
      <div className="mt-3 space-y-1 text-xs" role="status">
        {enabled && <p>Pair your phone over private HTTPS. Restarting Elsewhere clears the pair.</p>}
        {unavailable && <p>Couldn’t start phone reports. Turn them off before trying again.</p>}
        {copied && <p>Pairing key copied. Paste it only into your own phone automation.</p>}
        {ready?.source === "manual" && <p>Manual override for up to four hours or until Elsewhere restarts or the PC sleeps.</p>}
        {ready?.source === "phone" && <p>From a fresh phone report.</p>}
        {ready?.suggestedIdleMinutes && <p>Suggested wait: {ready.suggestedIdleMinutes} minutes (preview only).</p>}
        {ready?.presence === "unknown" && <p>No presence-based wait suggested.</p>}
        {(query.isError || change.isError) && <p>Presence settings couldn’t be loaded or updated.</p>}
      </div>
    </Tile>
  );
}
