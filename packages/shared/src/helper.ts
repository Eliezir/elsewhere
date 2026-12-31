import { z } from "zod";
import { makeLink, parseLink, type PhonePair } from "./phone";
import { MacAddressSchema } from "./ports";

/**
 * A home helper is a computer that stays on at home and runs Elsewhere. A sleeping PC only hears its own network,
 * so the phone and the other computers ask the helper over Tailscale, and it sends the wake packet there.
 */
export const HELPER_PORT = 47_617;

export type HelperPair = PhonePair;
export const helperLink = (helper: HelperPair): string => makeLink("helper", helper);
export const parseHelperLink = (link: string): HelperPair | null => parseLink("helper", link);

export const HelperAnswerSchema = z.object({ version: z.literal(1), /** The PC it wakes. */ name: z.string().max(100) });

export const HelperControlSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("on"), mac: MacAddressSchema, name: z.string().trim().max(100) }),
  z.object({ action: z.enum(["off", "code", "copy", "new-code"]) }),
]);
export type HelperControl = z.infer<typeof HelperControlSchema>;

export interface HelperStatus {
  /** `waiting`: on, but nothing can reach it yet. */
  state: "off" | "waiting" | "on";
  mac: string | null;
  name: string | null;
  /** Why it waits, or why the last request didn't work. */
  problem: string | null;
  /** The code as a picture, only in the answer to `code` and `new-code`. */
  code?: string;
}

export const HelperSaveInputSchema = z.object({ profileId: z.string().min(1).max(200), link: z.string().max(500) });
export type HelperSaveInput = z.infer<typeof HelperSaveInputSchema>;
/** `name` is the PC the helper wakes, which should be this one. */
export type HelperSaved = { ok: true; name: string } | { ok: false; error: string };

/** `wired` is false for Wi-Fi, which many PCs can't wake from. */
export type FoundMac = { ok: true; mac: string; wired: boolean } | { ok: false; error: string };

const TIMEOUT_MS = 10_000;

async function ask({ host, port, token }: HelperPair, path: string, method: "GET" | "POST"): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`http://${host}:${port}${path}`, { method, headers: { authorization: `Bearer ${token}` }, signal: abort.signal })
      .catch(() => { throw new Error("The home helper isn't answering. Check that it's on and that Tailscale is on here and there."); });
    if (response.status === 401) throw new Error("The home helper has a new code. Set it up again.");
    if (!response.ok) throw new Error("The home helper couldn't send the wake packet. Check its network.");
    return await response.json().catch(() => null);
  } finally {
    clearTimeout(timer);
  }
}

/** The name of the PC this helper wakes. */
export async function checkHelper(helper: HelperPair): Promise<string> {
  const answer = HelperAnswerSchema.safeParse(await ask(helper, "/v1/helper", "GET"));
  if (!answer.success) throw new Error("The home helper has another version of Elsewhere. Update both.");
  return answer.data.name;
}

/** Resolves when the helper sent the packet, which doesn't yet mean the PC woke up. */
export async function wakeWithHelper(helper: HelperPair): Promise<void> {
  await ask(helper, "/v1/wake", "POST");
}
