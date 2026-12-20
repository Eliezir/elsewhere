import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RgbAction, RgbPickTarget, RgbResult } from "@vmc/shared/rgb";
import { Button } from "@/components/controls";
import { Pill, Tile } from "@/components/Tile";

const KEY = ["local-pc-rgb"];
const FILES: Array<[RgbPickTarget, string]> = [
  ["executable", "OpenRGB application"], ["off", "Lights off profile"], ["restore", "Restore profile"],
];
const STATUS: Record<RgbResult["status"], string> = {
  updated: "Setup updated for this Elsewhere session.",
  cancelled: "",
  requested: "OpenRGB finished the request. Check the lights to confirm.",
  unsupported: "This control is only available on Windows.",
  busy: "An OpenRGB action is already running.",
  "invalid-selection": "Choose OpenRGB.exe and two different .orp files from the Windows system drive. Moved or linked files must be selected again.",
  "not-configured": "Choose the application and both profiles first.",
  "command-failed": "OpenRGB did not confirm the request. Check the installation and profiles.",
};

export function RgbCard({ index }: { index: number }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => window.api.getRgbStatus(), retry: false });
  const change = useMutation({
    mutationFn: (input: { pick: RgbPickTarget } | { action: RgbAction } | { clear: true }) =>
      "pick" in input ? window.api.chooseRgbFile(input.pick) : "action" in input ? window.api.applyRgb(input.action) : window.api.clearRgb(),
    onSuccess: (result) => client.setQueryData(KEY, result.state),
  });
  const config = query.data?.configured;
  const ready = config?.executable === true && config.off && config.restore;

  return (
    <Tile className="col-span-6" index={index} title="PC lighting" action={<Pill>{ready ? "Ready" : "Setup needed"}</Pill>}>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Create Lights Off and Restore profiles in OpenRGB and select them here. Elsewhere only asks OpenRGB to load them, and never modifies the files.
      </p>
      <div className="mt-3 space-y-2">
        {FILES.map(([kind, name]) => (
          <div key={kind} className="flex items-center justify-between gap-3 text-xs">
            <span>{name}{config?.[kind] ? " · selected" : ""}</span>
            <Button disabled={change.isPending} onClick={() => change.mutate({ pick: kind })} aria-label={`Choose ${name}`}>
              {config?.[kind] ? "Change" : "Choose"}
            </Button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "off" })}>Lights Off</Button>
        <Button disabled={!ready || change.isPending} onClick={() => change.mutate({ action: "restore" })}>Restore</Button>
        <Button disabled={change.isPending} onClick={() => change.mutate({ clear: true })}>Clear setup</Button>
      </div>
      <p className="mt-3 text-xs" role="status">
        {change.isPending ? "Working…" : query.isError || change.isError ? "Lighting controls are unavailable." : change.data ? STATUS[change.data.status] : ""}
      </p>
    </Tile>
  );
}
