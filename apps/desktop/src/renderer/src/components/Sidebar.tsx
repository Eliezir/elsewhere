import { CircleArrowUp, HardDrive, House, PanelLeft, PanelsTopLeft, Settings2 } from "lucide-react";
import mark from "@/assets/retro.png";
import { AnimatedSidebar, AnimatedSidebarMenuButton, AnimatedSidebarTrigger, useAnimatedSidebar } from "./motion/animated-sidebar";
import { visibleNav, type NavId } from "@/lib/nav";
import { useNavigate } from "@/lib/nav-context";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { clockTime, connectionLabel, connectionLabels, connectionState } from "@/lib/connection";
import { useLinkStatus, useNewVersion } from "@/data/hooks";

const icons = { overview: House, devPreview: PanelsTopLeft, storage: HardDrive, settings: Settings2 };

export function Sidebar({ active }: { active: NavId }) {
  const go = useNavigate();
  const { open } = useAnimatedSidebar();
  const [settings] = useSettings();
  const host = activeOf(settings);
  const link = useLinkStatus();
  const state = connectionState(host, link);
  const label = connectionLabel(state, link);
  const next = useNewVersion();
  // The rail is narrow: the time goes on the second line.
  const since = state === "asleep" && link.sleep?.at != null ? ` · since ${clockTime(link.sleep.at)}` : "";
  return <AnimatedSidebar panelClassName="app-rail" ariaLabel="Workspace">
    {/* The Mac's window buttons sit here. Windows has its own on the other side. */}
    <div className={"rail-top drag " + window.api.platform}>
      {open && window.api.platform !== "darwin" && <><img src={mark} alt="" /><strong>Elsewhere</strong></>}
      <AnimatedSidebarTrigger className="no-drag" title="Toggle sidebar"><PanelLeft size={18} /></AnimatedSidebarTrigger>
    </div>
    <nav aria-label="Sections">
      {visibleNav(settings.features).map(item => {
        const Icon = icons[item.id];
        return <div key={item.id} className="min-w-0" data-tour={item.id === "settings" ? "settings" : undefined}><AnimatedSidebarMenuButton isActive={item.id === active}
          icon={<Icon size={18} />} onSelect={() => go(item.id)}>{item.label}</AnimatedSidebarMenuButton></div>;
      })}
    </nav>
    {next && <button className="rail-update ui-pressable" onClick={() => go("update")} title={`Update to ${next.version}`} aria-label={`Update to ${next.version}`}>
      <CircleArrowUp size={19} aria-hidden />
      {open && <span className="truncate">Update to {next.version}</span>}
    </button>}
    <button data-tour="connection" className="rail-status" onClick={() => go("settings")} title={label} aria-label={label}>
      <span className={"dot " + state} />
      {open && <span className="truncate">{since ? connectionLabels[state] : label}<small className="block truncate">{state === "empty" ? "Open settings" : host.name + since}</small></span>}
    </button>
  </AnimatedSidebar>;
}
