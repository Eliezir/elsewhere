import type { FoundMac } from "@vmc/shared";
import { Button, TextField } from "@/components/controls";
import { ResultLine } from "@/components/ui";
import { useLinkStatus } from "@/data/hooks";
import { connectionState } from "@/lib/connection";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { useAction } from "@/lib/useAction";

/** The address a wake packet needs. While the PC is on, it can say it itself. */
export function MacField({ label, value, onChange }: { label: string; value: string; onChange: (mac: string) => void }) {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const online = hostKind(profile) === "pc" && connectionState(profile, useLinkStatus()) === "ok";
  const find = useAction(async () => {
    const found = await window.api.findMac({ host: profile.host.trim(), user: profile.user.trim() });
    if (!found.ok) throw new Error(found.error);
    onChange(found.mac);
    return found;
  }, {
    loadingMessage: "Asking the PC…",
    resolve: ({ wired }: Extract<FoundMac, { ok: true }>) => (wired ? "Found." : { state: "warning", message: "Found, but the PC is on Wi-Fi. Many PCs only wake over a cable." }),
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><TextField label={label} placeholder="aa:bb:cc:dd:ee:ff" autoComplete="off" spellCheck={false} value={value} onChange={(next) => { find.reset(); onChange(next); }} /></div>
        {online && <Button type="button" variant="outline" state={find.buttonState} loadingLabel="Finding…" successLabel="Found" onClick={() => void find.run()}>Find it</Button>}
      </div>
      <ResultLine className="empty:hidden" state={find.state} message={find.message} />
    </div>
  );
}
