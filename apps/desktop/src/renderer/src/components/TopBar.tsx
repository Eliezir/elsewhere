import { useState } from "react";
import { Check, ChevronDown, PanelLeft, Settings2 } from "lucide-react";
import { AnimatedSidebarTrigger } from "./motion/animated-sidebar";
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from "./motion/popover-morph";
import { useSettings } from "@/lib/settings";
import { activeOf, profilesOf, selectHost } from "@/lib/hosts";
import { connectionState, connectionLabels } from "@/lib/connection";
import { useLinkStatus } from "@/data/hooks";
import { useNavigate } from "@/lib/nav-context";
import { NAV_ITEMS, type NavId } from "@/lib/nav";
import mark from "@/assets/retro.png";

export function TopBar({ active }: { active: NavId }) {
  const [settings, update] = useSettings();
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const host = activeOf(settings);
  const state = connectionState(host, useLinkStatus());
  const go = useNavigate();
  function configure() { setOpen(false); go("settings"); }
  return <header className={"skybar drag " + window.api.platform}>
    <AnimatedSidebarTrigger className="no-drag" title="Toggle sidebar"><PanelLeft size={19} /></AnimatedSidebarTrigger>
    <img src={mark} alt="" className="size-10" />
    <strong>Elsewhere</strong><span aria-hidden> / </span>
    <span>{NAV_ITEMS.find(n => n.id === active)?.label}</span>
    <span className="sky-space" aria-hidden />
    <button className="sky-pause no-drag" aria-pressed={paused} onClick={() => setPaused(!paused)}>Pause sky animation</button>
    <MorphPopover open={open} onOpenChange={setOpen} className="no-drag">
      <MorphPopoverTrigger>
        <button className="host-trigger" aria-label={"Switch host, " + connectionLabels[state]}>
          <span className={"dot " + state} /><span className="truncate">{state === "empty" ? "Set up host" : host.name}</span><ChevronDown size={16} />
        </button>
      </MorphPopoverTrigger>
      <MorphPopoverContent className="host-picker">
        <strong>Computers</strong>
        {profilesOf(settings).map(p => <button key={p.id} onClick={() => { update(selectHost(settings, p.id)); setOpen(false); }}>
          <span className="truncate">{p.name || p.host || "New host"}</span>{host.id === p.id && <Check size={16} aria-label="Selected" />}
        </button>)}
        <button onClick={configure}>Manage connections</button>
      </MorphPopoverContent>
    </MorphPopover>
    <button aria-label="Settings" className="no-drag settings-button" onClick={configure}><Settings2 size={19} /></button>
  </header>;
}
