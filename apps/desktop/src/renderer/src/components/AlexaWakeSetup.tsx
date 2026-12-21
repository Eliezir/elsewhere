import { useLinkStatus } from "@/data/hooks";
import { alexaSshReadiness, type AlexaSshReadiness } from "@/lib/alexaWakeSetup";
import type { HostProfile } from "@/lib/settings";
import { VmTargetSchema } from "@vmc/shared";

const guidance = {
  "needs-target": "Add the SSH host and user for this PC before testing.",
  unchecked: "No SSH result for this profile yet.",
  responded: "The last SSH check reached this profile. That does not verify Alexa.",
  approval: "SSH asks for approval. Complete approval and check again before leaving home.",
  "no-response": "The last SSH check got no connection. The PC’s power state is unknown.",
} satisfies Record<AlexaSshReadiness, string>;

export function AlexaWakeSetup({ profile }: { profile: HostProfile }) {
  const link = useLinkStatus();
  const configured = VmTargetSchema.safeParse({
    host: profile.host.trim(), user: profile.user.trim(),
  }).success;
  const state = alexaSshReadiness(profile, configured, link);

  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
      <p><strong>Away from home:</strong> Run your existing routine in Alexa. Elsewhere can check SSH afterward, but cannot start or verify the routine.</p>
      <p role="status">{guidance[state]}</p>
      <details>
        <summary className="cursor-pointer">How to test before relying on it</summary>
        <ol className="list-decimal space-y-1 pl-5 pt-1">
          <li>While the PC is awake, use Check SSH below for a fresh baseline.</li>
          <li>With a way to recover locally, test from outside your home network. Run the Alexa routine yourself and choose Wait for SSH.</li>
          <li>If Windows starts but SSH does not reconnect, check whether WSL and its Tailscale connection started. No SSH response does not mean the PC is off.</li>
        </ol>
      </details>
    </div>
  );
}
