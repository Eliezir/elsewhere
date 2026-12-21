import { useState } from "react";
import { PanelLeft } from "lucide-react";
import { AnimatedSidebarTrigger } from "./motion/animated-sidebar";
import { NAV_ITEMS, type NavId } from "@/lib/nav";
import mark from "@/assets/retro.png";

export function TopBar({ active }: { active: NavId }) {
  const [paused, setPaused] = useState(false);
  return <header className={"skybar drag " + window.api.platform}>
    <AnimatedSidebarTrigger className="no-drag" title="Toggle sidebar"><PanelLeft size={19} /></AnimatedSidebarTrigger>
    <img src={mark} alt="" className="size-10" />
    <strong>Elsewhere</strong><span aria-hidden> / </span>
    {/* The page title: pages do not repeat it. */}
    <h1>{NAV_ITEMS.find(n => n.id === active)?.label}</h1>
    <span className="sky-space" aria-hidden />
    <button className="sky-pause no-drag" aria-pressed={paused} onClick={() => setPaused(!paused)}>Pause sky animation</button>
  </header>;
}
