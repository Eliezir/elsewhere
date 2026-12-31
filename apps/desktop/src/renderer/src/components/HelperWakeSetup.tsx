import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, TextField } from "@/components/controls";
import { ResultLine } from "@/components/ui";
import { useHelperWake } from "@/data/hooks";
import type { HostProfile } from "@/lib/settings";
import { useAction } from "@/lib/useAction";

const STEPS = [
  "Pick a computer that stays on at home, like an old laptop or a mini PC. It can't be the PC you want to wake.",
  "Install Elsewhere and Tailscale on it, and sign in to the same Tailscale account.",
  "There, open Settings, PC & Peripherals, Home helper, and turn it on.",
  "Press Copy link there and paste it here.",
];

/** Lets Wake work from any network without Alexa: a computer that stays on at home sends the wake packet. */
export function HelperWakeSetup({ profile }: { profile: HostProfile }) {
  return <Setup key={profile.id} profile={profile} />;
}

function Setup({ profile }: { profile: HostProfile }) {
  const queryClient = useQueryClient();
  const saved = useHelperWake(profile.id);
  const [link, setLink] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["helper-wake", profile.id] });

  const save = useAction(async () => {
    const result = await window.api.saveHelperWake({ profileId: profile.id, link: link.trim() });
    if (!result.ok) throw new Error(result.error);
    setLink("");
    await refresh();
    return result.name;
  }, { loadingMessage: "Asking the home helper…", resolve: (name: string) => `Saved. The helper answered, and it wakes ${name || "your PC"}.` });

  const remove = async () => {
    await window.api.removeHelperWake(profile.id);
    setLink("");
    save.reset();
    await refresh();
  };

  return (
    <section aria-label="Wake with a home helper" className="flex flex-col gap-3 rounded-[14px] border border-[var(--hairline)] bg-[var(--inset)] p-4">
      <div>
        <div className="text-sm font-medium">Wake with a home helper</div>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {saved ? `On, through ${saved.host}. Wake works from any network while that computer is on.` : "Another computer that stays on at home wakes the PC for you, from any network. No other service needed."}
        </p>
      </div>
      <details className="text-xs leading-relaxed text-[var(--text-secondary)]">
        <summary className="cursor-pointer">How to set it up</summary>
        <ol className="list-decimal space-y-1 pl-5 pt-1.5">{STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
      </details>
      <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void save.run(); }}>
        <TextField label={saved ? "Helper link (saved)" : "Helper link"} placeholder={saved ? "Paste a new one to replace it" : "elsewhere://helper?…"} type="password" autoComplete="off" value={link} onChange={(value) => { save.reset(); setLink(value); }} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant="primary" state={save.buttonState} loadingLabel="Checking…" successLabel="Saved" disabled={link.trim() === ""}>Save and check</Button>
          {saved && <Button type="button" size="sm" variant="ghost" disabled={save.busy} onClick={() => void remove()}>Remove</Button>}
        </div>
      </form>
      <ResultLine className="empty:hidden" state={save.state} message={save.message} />
    </section>
  );
}
