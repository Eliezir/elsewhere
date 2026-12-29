import { requireOptionalNativeModule } from "expo";

/** `modules/pc-card`. Null on the web, and in 0.3.0, which can still get this code as an update. */
export const native = requireOptionalNativeModule<{
  keepRunning(): boolean;
  /** False when Tailscale isn't on this phone. */
  turnOnTailscale(): boolean;
  /** The same. */
  openTailscale(): boolean;
}>("PcCard");
