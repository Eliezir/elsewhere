import { HardDrive, House, PanelsTopLeft, Settings2 } from "lucide-react";
import { AnimatedSidebar, AnimatedSidebarMenuButton, useAnimatedSidebar } from "./motion/animated-sidebar";
import { NAV_ITEMS, type NavId } from "@/lib/nav";
import { useNavigate } from "@/lib/nav-context";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { connectionLabels, connectionState } from "@/lib/connection";
import { useLinkStatus } from "@/data/hooks";

const icons = { overview: House, devPreview: PanelsTopLeft, storage: HardDrive, settings: Settings2 };

export function Sidebar({ active }: { active: NavId }) {
  const go = useNavigate();
  const { open } = useAnimatedSidebar();
  const [settings] = useSettings();
  const host = activeOf(settings);
  const state = connectionState(host, useLinkStatus());
  return <AnimatedSidebar panelClassName="app-rail" ariaLabel="Workspace">
    {open && <small>Workspace</small>}
    <nav aria-label="Sections">
      {NAV_ITEMS.map(item => {
        const Icon = icons[item.id];
        return <AnimatedSidebarMenuButton key={item.id} isActive={item.id === active}
          icon={<Icon size={19} />} onSelect={() => go(item.id)}>{item.label}</AnimatedSidebarMenuButton>;
      })}
    </nav>
    <button className="rail-status" onClick={() => go("settings")} title={connectionLabels[state]} aria-label={connectionLabels[state]}>
      <span className={"dot " + state} />
      {open && <span className="truncate">{connectionLabels[state]}<small className="block truncate">{state === "empty" ? "Open settings" : host.name}</small></span>}
    </button>
    {open && <span className="rail-signature">by Done.</span>}
  </AnimatedSidebar>;
}
