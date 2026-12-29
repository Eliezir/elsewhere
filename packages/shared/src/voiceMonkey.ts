/** Voice Monkey fires an Alexa routine from a web request. The routine wakes the PC, because nothing can reach a sleeping one from another network. */
const URL = "https://api-v3.voicemonkey.io/trigger";

export interface WakeKey { device: string; token: string }

const PROBLEMS: Record<string, string> = {
  INVALID_TOKEN: "Voice Monkey doesn't accept this token. Copy it again.",
  UNAUTHORIZED: "Voice Monkey doesn't accept this token. Copy it again.",
  DEVICE_NOT_FOUND: "Voice Monkey has no trigger with this ID.",
  MONTHLY_QUOTA_EXCEEDED: "Voice Monkey's monthly limit is used up.",
  THROTTLED: "Too many tries. Wait a few minutes.",
  ALEXA_TRIGGER_FAILED: "Alexa didn't take the request. Try again.",
};

/** Resolves when Alexa took the request, which doesn't yet mean the PC woke up. */
export async function triggerWake(key: WakeKey): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10_000);
  try {
    const response = await fetch(URL, { method: "POST", headers: { authorization: `Bearer ${key.token}`, "content-type": "application/json" }, body: JSON.stringify({ device: key.device }), signal: abort.signal })
      .catch(() => { throw new Error("Couldn't reach Voice Monkey. Check your internet."); });
    if (response.ok) return;
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(PROBLEMS[error ?? ""] ?? "Voice Monkey couldn't run the routine.");
  } finally {
    clearTimeout(timer);
  }
}
