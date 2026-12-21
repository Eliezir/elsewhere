import { AlexaWakeSetup } from "@/components/AlexaWakeSetup";
import { Button, Segmented, TextField, ToggleRow } from "@/components/controls";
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
  const wakeMethod = active.wakeMethod === "alexa" ? "alexa" : "lan";
  const options = profiles.map((profile) => ({ value: profile.id, label: profile.name || "Host" }));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Segmented id="host-profile" label="Primary host" options={options} value={active.id} onChange={(id) => update(selectHost(settings, id))} />
        <Button onClick={() => update(addHost(settings, `host-${Date.now().toString(36)}`))} aria-label="Add a host" className="!px-3 !py-1 text-xs">
          +
        </Button>
        {profiles.length > 1 && (
          <Button onClick={() => update(removeActive(settings))} aria-label="Remove this host" className="!px-3 !py-1 text-xs">
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--text-secondary)]">The primary host is the one the menu bar, Home and Dev Preview follow. Switch it any time.</p>
      <Segmented id="host-kind" label="Type" options={KINDS} value={hostKind(active)} onChange={(kind) => update(editActive(settings, { kind }))} />
      {hostKind(active) === "pc" && <Segmented
        id="wake-method"
        label="Wake method"
        options={[{ value: "lan", label: "Local network" }, { value: "alexa", label: "Existing Alexa routine" }]}
        value={wakeMethod}
        onChange={(method) => update(editActive(settings, { wakeMethod: method }))}
      />}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Name" value={active.name} onChange={(value) => update(editActive(settings, { name: value }))} />
        {wakeMethod === "lan" && <TextField label="MAC address (for Wake)" placeholder="aa:bb:cc:dd:ee:ff" value={active.mac} onChange={(value) => update(editActive(settings, { mac: value }))} />}
      </div>
      {hostKind(active) === "pc" && wakeMethod === "alexa" && <AlexaWakeSetup profile={active} />}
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
    <div className="mt-3 border-t border-white/5 pt-2">
      <div className="text-xs text-[var(--text-secondary)]">Other machines</div>
      {profiles
        .filter((profile) => profile.id !== active.id)
        .map((profile) => (
          <ToggleRow
            key={profile.id}
            label={profile.name || "Host"}
            hint="Shown in Storage while this is on. Turn it off to keep it saved without using it."
            checked={profile.enabled !== false}
            onChange={(enabled) => update(setHostEnabled(settings, profile.id, enabled))}
          />
        ))}
    </div>
  );
}
