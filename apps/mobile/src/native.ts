import { requireOptionalNativeModule } from "expo";

/** `modules/pc-card`. Null on the web. */
export const native = requireOptionalNativeModule<{
  keepRunning(): boolean;
  /** Whether the phone is dark now. Right also while no screen is open, unlike `Appearance`. */
  isDark(): boolean;
  addListener(event: "onDark", listener: () => void): { remove(): void };
  /** False when Tailscale isn't on this phone. */
  turnOnTailscale(): boolean;
  /** The same. */
  openTailscale(): boolean;
  setTile(label: string, detail: string, on: boolean, action: string): void;
  /** False when this Android can't offer it. */
  addTile(): boolean;
}>("PcCard");
