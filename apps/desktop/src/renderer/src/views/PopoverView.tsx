import { useSyncExternalStore } from "react";
import { Clock3, MonitorCheck } from "lucide-react";
import { useLinkStatus, useVmSnapshot } from "@/data/hooks";
import { formatDiskGb } from "@/lib/format";
import { useSettings } from "@/lib/settings";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionLabels, connectionState, lastReading, profileKey } from "@/lib/connection";
import { Button } from "@/components/motion/button/base";
import type { NavId } from "@/lib/nav";
import mark from "@/assets/retro.png";

function subscribe(handler: () => void) {
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

function readCount() {
  try { return localStorage.getItem("elsewhere:previews"); } catch { return null; }
}

function previewStatus(raw: string | null, key: string) {
  try {
    const entry = JSON.parse(raw ?? "null");
    if (entry?.key === key && Number.isInteger(entry.count) && entry.count >= 0 && Number.isSafeInteger(entry.at)) {
      return entry.count + (entry.count === 1 ? " preview" : " previews") + " · " + lastReading(entry.at);
    }
  } catch { /* No usable scan yet. */ }
  return "Open Dev Preview to scan WSL";
}

function open(section: NavId) {
  void window.api.openMainWindow(section);
}

export function PopoverView() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const state = connectionState(profile, useLinkStatus());
  const snapshot = useVmSnapshot(state === "ok");
  const count = useSyncExternalStore(subscribe, readCount);
  const disk = snapshot.data?.health;
  const hasDisk = disk && disk.diskTotalGb > 0;
  const online = state === "ok";
  const pc = hostKind(profile) === "pc";
  const free = hasDisk ? formatDiskGb(disk.diskTotalGb - disk.diskUsedGb) + " free of " + formatDiskGb(disk.diskTotalGb) : "";
  return <main className="tray">
    <header><img src={mark} alt="" /><div className="min-w-0">
      <h1 className="truncate">Elsewhere{state !== "empty" && " / " + profile.name}</h1>
      <span role="status"><span className={"dot " + state} />{connectionLabels[state]}</span>
    </div></header>
    <section>
      {online && <>
        <strong>{pc ? previewStatus(count, profileKey(profile)) : "Virtual machine connected"}</strong>
        {hasDisk ? <><p>{free}{pc && " in WSL"}</p>
          <meter aria-label="Disk used or reserved" value={disk.diskUsedGb} max={disk.diskTotalGb} />
          <small>Last reading {lastReading(snapshot.dataUpdatedAt)}</small></> : <p>Disk reading unavailable</p>}
      </>}
      {state === "offline" && <><strong>Current status unknown</strong>
        {hasDisk ? <p><Clock3 size={14} /> Last reading {lastReading(snapshot.dataUpdatedAt)} · {free}</p> : <p>No current reading. Check your private connection.</p>}</>}
      {state === "checking" && <><strong>Checking this host</strong><p>Waiting for a response over SSH.</p></>}
      {state === "empty" && <><strong>Add your first computer</strong><p>Set the host address and SSH user in Settings.</p></>}
      {state === "approval" && <><strong>SSH needs a new session</strong><p>Review the selected computer in Connection settings before approving.</p></>}
    </section>
    <div className="tray-actions">
      {online && pc && <Button variant="secondary" onClick={() => open("devPreview")}>Dev Preview</Button>}
      {online && <Button onClick={() => open("storage")}>Review storage</Button>}
      {state === "offline" && <Button variant="secondary" onClick={() => void window.api.refreshLinkStatus()}>Check again</Button>}
      {!online && <Button onClick={() => open("settings")}>{state === "empty" ? "Add computer" : "Connection settings"}</Button>}
    </div>
    <footer><button onClick={() => open("overview")}><MonitorCheck size={15} /> Open Elsewhere</button><span>by Done.</span></footer>
  </main>;
}
