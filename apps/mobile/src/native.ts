import { requireOptionalNativeModule } from "expo";

/** `modules/pc-card`. Null on the web. */
export const native = requireOptionalNativeModule<{
  keepRunning(): boolean;
  /** False when Tailscale isn't on this phone. */
  turnOnTailscale(): boolean;
  /** The same. */
  openTailscale(): boolean;
  setTile(label: string, detail: string, on: boolean, action: string): void;
  /** False when this Android can't offer it. */
  addTile(): boolean;
}>("PcCard");
