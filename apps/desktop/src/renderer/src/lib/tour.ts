import type { Features } from "@vmc/shared";
import { FINISH_MINUTES } from "@vmc/shared";

export interface TourStop { target: string; title: string; text: string }

/** What the tour points at on Home. It only shows what someone chose to use. */
export function tourStops(features: Features, { mac, pc }: { mac: boolean; /** The active computer is a Windows PC, so Home has its shortcuts. */ pc: boolean }): TourStop[] {
  const at = (name: string) => `[data-tour="${name}"]`;
  const stops: (TourStop | false)[] = [
    { target: at("connection"), title: "Your connection", text: "Green means Elsewhere reaches the PC. Click it to change the address or add another computer." },
    features.devPreview && { target: at("projects"), title: "Running projects", text: "Electron projects you start in WSL show up here. Open one in its own window and see your changes live." },
    features.cleanup && { target: at("cleanup"), title: "Free space", text: "See what takes up space and clear old caches. Nothing is cleared until you choose it." },
    pc && features.gaming && { target: at("gaming"), title: "Gaming mode", text: "Stops WSL and the dev tools to free memory before a game. The connection comes back when the PC restarts." },
    pc && { target: at("power"), title: "Power", text: mac ? "Put the PC to sleep, restart it, shut it down or wake it up." : "Put a PC to sleep, restart it or shut it down." },
    pc && features.lights && { target: at("lights"), title: "Lights", text: "Turns the PC's RGB off and on, with the OpenRGB profiles you pick on the PC." },
    pc && features.keyboard && { target: at("keyboard"), title: "Keyboard and mouse", text: mac ? "Lends this Mac's keyboard and mouse to the PC." : "Lends the Mac's keyboard and mouse to the PC." },
    pc && { target: at("finish"), title: "Going to bed?", text: `Shuts the PC down one time, once no agent or build has run for ${FINISH_MINUTES} minutes.` },
    { target: at("settings"), title: "Change it later", text: "Settings has the features, the phone app and waking from far away. You can start this tour again under Features." },
  ];
  return stops.filter((stop) => stop !== false);
}
