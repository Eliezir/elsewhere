import { useState } from "react";
import { PanelLeft } from "lucide-react";
import { AnimatedSidebarTrigger } from "./motion/animated-sidebar";
import mark from "@/assets/retro.png";

export function TopBar({ title, sidebar = true }: { title: string; /** The first steps have no pages to switch between. */ sidebar?: boolean }) {
  const [paused, setPaused] = useState(false);
  return <header className={"skybar drag " + window.api.platform}>
    {sidebar && <AnimatedSidebarTrigger className="no-drag" title="Toggle sidebar"><PanelLeft size={19} /></AnimatedSidebarTrigger>}
    <img src={mark} alt="" className="size-10" />
    <strong>Elsewhere</strong><span aria-hidden> / </span>
    {/* The page title: pages do not repeat it. */}
    <h1>{title}</h1>
    <span className="sky-space" aria-hidden />
    <button className="sky-pause no-drag" aria-pressed={paused} onClick={() => setPaused(!paused)}>Pause sky animation</button>
  </header>;
}
