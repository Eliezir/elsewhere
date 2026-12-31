import type { FeatureId, Features } from "@vmc/shared";
import { Gamepad2, HardDrive, Keyboard, PanelsTopLeft, Rainbow } from "lucide-react";
import type { ReactNode } from "react";
import { SwitchControl } from "@/components/controls";
import { SettingsRow } from "@/components/ui/Section";

interface Feature { id: FeatureId; icon: ReactNode; title: string; detail: string }

function featureList(): Feature[] {
  const mac = window.api.platform === "darwin";
  return [
    { id: "devPreview", icon: <PanelsTopLeft />, title: "Dev Preview", detail: `Opens the Electron projects running in WSL in their own windows, and makes their ports work on this ${mac ? "Mac" : "PC"}.` },
    { id: "cleanup", icon: <HardDrive />, title: "Cleanup", detail: "Shows what takes up space, clears caches and old build files, and warns when a disk is almost full." },
    { id: "lights", icon: <Rainbow />, title: "Lights", detail: mac ? "Turns the PC's RGB off and on. Needs OpenRGB on the PC." : "Turns this PC's RGB off and on, also from your Mac and phone. Needs OpenRGB." },
    { id: "keyboard", icon: <Keyboard />, title: "Keyboard and mouse", detail: "Lends the Mac's keyboard and mouse to the PC. Needs Lan Mouse on both." },
    { id: "gaming", icon: <Gamepad2 />, title: "Gaming mode", detail: "Stops WSL and the dev tools to free memory before a game." },
  ];
}

export function FeatureRows({ features, without = [], onChange }: { features: Features; /** Features that make no sense on this computer yet. */ without?: readonly FeatureId[]; onChange: (features: Features) => void }) {
  return featureList().filter(({ id }) => !without.includes(id)).map(({ id, icon, title, detail }) => (
    <SettingsRow key={id} icon={icon} title={title} description={<span className="whitespace-normal">{detail}</span>}
      control={<SwitchControl label={title} checked={features[id]} onChange={(on) => onChange({ ...features, [id]: on })} />} />
  ));
}
