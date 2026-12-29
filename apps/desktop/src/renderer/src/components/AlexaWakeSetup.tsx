import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, TextField } from "@/components/controls";
import { ResultLine } from "@/components/ui";
import { useAlexaWake } from "@/data/hooks";
import type { HostProfile } from "@/lib/settings";
import { useAction } from "@/lib/useAction";

const STEPS = [
  "In the Alexa app, open Skills & Games, then enable the skill called Voice Monkey and link it.",
  "In Voice Monkey, sign in with the same Amazon account and add a Routine Trigger. Call it “Wake PC” and copy its ID.",
  "In API Tokens, create a token called “Elsewhere” and copy it. The one from your phone works too.",
  "In the Alexa app, make a routine. Under When this happens, choose Smart Home, Alexa Voice Monkey v3, VM Routines, then Wake PC.",
  "Under Add action, choose Smart Home, your PC, then Power On. Your PC has to be a Wake-on-LAN device in Alexa. It can show as unresponsive and still work.",
];

/** Lets Wake work from any network: Voice Monkey runs an Alexa routine, and the Echo at home wakes the PC. */
export function AlexaWakeSetup({ profile }: { profile: HostProfile }) {
  // Another PC starts with empty fields, never with this one's token.
  return <Setup key={profile.id} profile={profile} />;
}

function Setup({ profile }: { profile: HostProfile }) {
  const queryClient = useQueryClient();
  const saved = useAlexaWake(profile.id);
  const [device, setDevice] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const trigger = (device ?? saved ?? "").trim();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["alexa-wake", profile.id] });

  const save = useAction(async () => {
    const result = await window.api.saveAlexaWake({ profileId: profile.id, device: trigger, token: token.trim() });
    if (!result.ok) throw new Error(result.error ?? "Voice Monkey couldn't run the routine.");
    setToken("");
    setDevice(null);
    await refresh();
  }, { loadingMessage: "Asking Alexa…", resolve: () => "Saved. Alexa got it, so your routine should have run." });

  const remove = async () => {
    await window.api.removeAlexaWake(profile.id);
    setDevice(null);
    setToken("");
    save.reset();
    await refresh();
  };

  return (
    <section aria-label="Wake with Alexa" className="flex flex-col gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--inset)] p-4">
      <div>
        <div className="text-sm font-medium">Wake with Alexa</div>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {saved ? "On. Wake works from any network." : "Wakes the PC from any network, through a free service called Voice Monkey and an Echo at home."}
        </p>
      </div>
      <details open={saved === null ? true : undefined} className="text-xs leading-relaxed text-[var(--text-secondary)]">
        <summary className="cursor-pointer">How to set it up</summary>
        <ol className="list-decimal space-y-1 pl-5 pt-1.5">{STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
        <Button size="sm" variant="outline" className="mt-2.5" onClick={() => void window.api.openVoiceMonkey()}>Open Voice Monkey</Button>
      </details>
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void save.run(); }}>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Trigger ID" placeholder="wake-pc-3f7k2" autoComplete="off" spellCheck={false} value={device ?? saved ?? ""} onChange={(value) => { save.reset(); setDevice(value); }} />
          <TextField label={saved ? "Token (saved)" : "Token"} placeholder={saved ? "Paste a new one to replace it" : ""} type="password" autoComplete="off" value={token} onChange={(value) => { save.reset(); setToken(value); }} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant="primary" state={save.buttonState} loadingLabel="Testing…" successLabel="Saved" disabled={trigger === "" || (token.trim() === "" && !saved)}>Save and test</Button>
          {saved && <Button type="button" size="sm" variant="ghost" disabled={save.busy} onClick={() => void remove()}>Remove</Button>}
        </div>
      </form>
      <ResultLine className="empty:hidden" state={save.state} message={save.message} />
    </section>
  );
}
