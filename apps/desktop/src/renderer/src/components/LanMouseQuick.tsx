import { useQueryClient } from "@tanstack/react-query";
import { Keyboard, Mouse } from "lucide-react";
import { Button } from "@/components/controls";
import { ResultLine, SettingsRow, SkeletonRow, useAction } from "@/components/ui";
import { useHostAppStatus, useLanMouse } from "@/data/hooks";
import { activeOf } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";

const SHARE_MINUTES = 15;

/** Lan Mouse on the PC (open / close / set up) and sharing this Mac's keyboard and mouse. */
export function LanMouseQuick() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const target = { host: profile.host.trim(), user: profile.user.trim() };
  const queryClient = useQueryClient();
  const app = useHostAppStatus(profile.host, profile.user);
  const share = useLanMouse();
  const appState = app.data?.state ?? "stopped";
  const appReachable = app.data?.reachable === true;
  const appRunning = appState === "running" || appState === "started";
  const macRunning = share.data?.running === true;
  const sharing = share.data?.active === true;
  const left = share.data?.backAt ? Math.max(1, Math.ceil((share.data.backAt - Date.now()) / 60000)) : null;
  const appAction = appState === "not-set-up" ? "setup" : appRunning ? "close" : "open";

  const toggleApp = useAction(
    async () => {
      const result = await window.api.controlHostApp({ target, app: "lan-mouse", action: appAction });
      queryClient.setQueryData(["host-app", "lan-mouse", target.host, target.user], result);
      return result;
    },
    {
      loadingMessage: appAction === "setup" ? "Setting up Lan Mouse on the PC…" : appAction === "close" ? "Closing Lan Mouse on the PC…" : "Opening Lan Mouse on the PC…",
      resolve: (result) =>
        result.error ? { state: "error", message: result.error }
          : !result.reachable ? { state: "error", message: `${profile.name} isn't reachable.` }
          : result.state === "running" || result.state === "started" ? "Lan Mouse is running on the PC."
          : result.state === "stopped" ? "Lan Mouse is closed on the PC."
          : undefined,
    },
  );

  const toggleShare = useAction(
    async () => {
      const result = await window.api.controlLanMouse(sharing ? { action: "stop" } : { action: "share", minutes: SHARE_MINUTES });
      queryClient.setQueryData(["lan-mouse"], result);
      return result;
    },
    {
      loadingMessage: sharing ? "Bringing the keyboard and mouse back…" : "Sending the keyboard and mouse to the PC…",
      resolve: (result) =>
        result.error ? { state: "error", message: result.error }
          : result.active ? `Keyboard and mouse go to the PC for ${SHARE_MINUTES} min.`
          : "Keyboard and mouse are back on this Mac.",
    },
  );

  if (app.isPending && share.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <SettingsRow
        icon={<Mouse />}
        title={`Lan Mouse on ${profile.name}`}
        description={app.isPending ? "Checking…" : !appReachable ? "Not reachable" : appState === "not-set-up" ? "Needs one-time setup" : appRunning ? "Running" : "Closed"}
        control={
          <Button
            size="sm"
            variant="outline"
            state={toggleApp.buttonState}
            loadingLabel={appAction === "setup" ? "Setting up…" : appAction === "close" ? "Closing…" : "Opening…"}
            successLabel="Done"
            disabled={!appReachable || appState === "not-installed" || toggleShare.busy}
            onClick={() => void toggleApp.run()}
          >
            {appAction === "setup" ? "Set up" : appAction === "close" ? "Close Lan Mouse" : "Open Lan Mouse"}
          </Button>
        }
      >
        {toggleApp.state !== "idle" ? <ResultLine state={toggleApp.state} message={toggleApp.message} /> : null}
      </SettingsRow>
      <SettingsRow
        icon={<Keyboard />}
        title="Keyboard and mouse"
        description={!macRunning ? "Open Lan Mouse on this Mac" : sharing ? (left === null ? "Going to the PC" : `Back on the Mac in ${left} min`) : "Staying on this Mac"}
        control={
          <Button
            size="sm"
            variant={sharing ? "outline" : "primary"}
            state={toggleShare.buttonState}
            loadingLabel={sharing ? "Bringing back…" : "Sending…"}
            successLabel="Done"
            disabled={!macRunning || toggleApp.busy}
            onClick={() => void toggleShare.run()}
          >
            {sharing ? "Bring back" : `Use for ${SHARE_MINUTES} min`}
          </Button>
        }
      >
        {toggleShare.state !== "idle" ? <ResultLine state={toggleShare.state} message={toggleShare.message} /> : null}
      </SettingsRow>
    </div>
  );
}
