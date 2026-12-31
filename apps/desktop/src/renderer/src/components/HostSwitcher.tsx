import { useQueryClient } from "@tanstack/react-query";
import { AlexaWakeSetup } from "@/components/AlexaWakeSetup";
import { HelperWakeSetup } from "@/components/HelperWakeSetup";
import { MacField } from "@/components/MacField";
import { Plus } from "lucide-react";
import { Button, Segmented, SwitchControl, TextField } from "@/components/controls";
import { WakeButton } from "@/components/WakeButton";
import { activeOf, addHost, editActive, hostKind, profilesOf, removeActive, selectHost, setHostEnabled } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const KINDS = [
  { value: "pc", label: "PC" },
  { value: "vm", label: "VM" },
] as const;

export function HostSwitcher() {
  const [settings, update] = useSettings();
  const profiles = profilesOf(settings);
  const active = activeOf(settings);
  const queryClient = useQueryClient();
  const options = profiles.map((profile) => ({ value: profile.id, label: profile.name || "Host" }));

  const remove = () => {
    void window.api.removeAlexaWake(active.id).finally(() => queryClient.removeQueries({ queryKey: ["alexa-wake", active.id] }));
    void window.api.removeHelperWake(active.id).finally(() => queryClient.removeQueries({ queryKey: ["helper-wake", active.id] }));
    update(removeActive(settings));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented id="host-profile" label="Primary host" options={options} value={active.id} onChange={(id) => update(selectHost(settings, id))} />
        <Button size="sm" variant="outline" icon={<Plus size={14} aria-hidden="true" />} onClick={() => update(addHost(settings, `host-${Date.now().toString(36)}`))} aria-label="Add a host">
          Add
        </Button>
        {profiles.length > 1 && (
          <Button size="sm" variant="ghost" onClick={remove} aria-label="Remove this host">
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--text-secondary)]">The primary host is the one the menu bar, Home and Dev Preview follow. Switch it any time.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented id="host-kind" label="Type" options={KINDS} value={hostKind(active)} onChange={(kind) => update(editActive(settings, { kind }))} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Name" value={active.name} onChange={(value) => update(editActive(settings, { name: value }))} />
        {hostKind(active) === "pc" && <MacField key={active.id} label="MAC address (to wake it at home)" value={active.mac} onChange={(value) => update(editActive(settings, { mac: value }))} />}
      </div>
      {hostKind(active) === "pc" && <HelperWakeSetup profile={active} />}
      {hostKind(active) === "pc" && <AlexaWakeSetup profile={active} />}
      {hostKind(active) === "pc" && <WakeButton profile={active} />}
    </div>
  );
}

export function OtherMachines() {
  const [settings, update] = useSettings();
  const profiles = profilesOf(settings);
  const active = activeOf(settings);
  if (profiles.length < 2) return null;
  return (
    <div className="mt-4 border-t border-[var(--hairline)] pt-3">
      <div className="text-xs font-semibold text-[var(--text-secondary)]">Other machines</div>
      {profiles
        .filter((profile) => profile.id !== active.id)
        .map((profile) => (
          <div key={profile.id} className="flex items-center justify-between gap-4 py-2">
            <div className="min-w-0">
              <div className="text-sm">{profile.name || "Host"}</div>
              <div className="mt-0.5 text-xs text-[var(--text-secondary)]">Shown in Storage while this is on. Turn it off to keep it saved without using it.</div>
            </div>
            <SwitchControl
              label={profile.name || "Host"}
              checked={profile.enabled !== false}
              onChange={(enabled) => update(setHostEnabled(settings, profile.id, enabled))}
            />
          </div>
        ))}
    </div>
  );
}
