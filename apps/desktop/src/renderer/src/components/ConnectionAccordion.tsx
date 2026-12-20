import { useHostName } from "@/lib/useHost";
import { Accordion } from "@base-ui/react/accordion";
import { ConnectTailscaleButton } from "./ConnectTailscaleButton";
import { VmTerminalButton } from "./TerminalButtons";
import { Tile } from "./Tile";
import type { OverviewModel } from "@/views/overview/model";

export function ConnectionAccordion({ model }: { model: OverviewModel }) {
  const host = useHostName();
  const { connection } = model;
  const lines = [
    { name: "Status", detail: connection.headline },
    { name: "This Mac", detail: connection.selfName ?? "unknown" },
    { name: `${host} address`, detail: connection.dnsName ?? "not found" },
  ];
  return (
    <Tile index={4} className="max-h-[52%] shrink-0 overflow-y-auto !p-1.5">
      <Accordion.Root defaultValue={["connection"]} className="flex flex-col">
        <Accordion.Item value="connection" className="rounded-2xl">
          <Accordion.Header>
            <Accordion.Trigger className="group flex w-full cursor-default items-center justify-between rounded-2xl px-3 py-3 text-left outline-none transition-colors duration-200 hover:bg-white/5">
              <span>Connection</span>
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                {connection.ip ?? "—"}
                <span aria-hidden="true" className="transition-transform duration-300 group-data-[panel-open]:rotate-180">
                  ⌄
                </span>
              </span>
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-300 ease-out data-[ending-style]:h-0 data-[starting-style]:h-0">
            <div className="space-y-1 px-3 pb-3 text-xs">
              <ConnectTailscaleButton className="pt-2" />
              {connection.health === "ok" && <VmTerminalButton label={`Open a ${host} terminal`} className="pt-2" />}
              {lines.map((line) => (
                <div key={line.name} className="flex justify-between gap-3">
                  <span>{line.name}</span>
                  <span className="truncate text-[var(--text-secondary)]">{line.detail}</span>
                </div>
              ))}
            </div>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    </Tile>
  );
}
