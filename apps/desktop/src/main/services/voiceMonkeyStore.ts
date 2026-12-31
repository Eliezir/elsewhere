import type { WakeKey } from "@vmc/shared/voice-monkey";
import { createProfileStore } from "./privateFile";

/** The Voice Monkey key for each PC profile. */
export const createVoiceMonkeyStore = (file: string) => createProfileStore<WakeKey>(file, (saved) => {
  const key = saved as Partial<WakeKey> | null;
  return typeof key?.device === "string" && typeof key.token === "string" ? { device: key.device, token: key.token } : null;
});
