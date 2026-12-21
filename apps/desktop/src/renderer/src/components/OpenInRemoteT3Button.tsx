import { Button } from "@/components/controls";
import { ResultLine, useAction } from "@/components/ui";
import { useTools } from "@/data/hooks";
import type { Worktree } from "@/data/types";
import { useSettings } from "@/lib/settings";
import { useHostName } from "@/lib/useHost";

export function OpenInRemoteT3Button({ tree, reachable }: { tree: Worktree; reachable: boolean }) {
  const [settings] = useSettings();
  const host = useHostName();
  const info = useTools().data?.t3code;
  const installed = info?.installed ?? false;
  const open = useAction(
    () => window.api.openInRemoteT3({ target: { host: settings.host.trim(), user: settings.user.trim() }, path: tree.path, branch: tree.branch }),
    {
      loadingMessage: `Contacting ${host}…`,
      resolve: (result) => {
        if (!result.ok) return { state: "error", message: result.error ?? "T3 Code couldn't be opened." };
        if (result.opened === "thread") return `Opened its thread${result.title ? `: ${result.title}` : ""}.`;
        if (result.copied === "branch") return `T3 Code is open and the branch name “${tree.branch}” is copied. In the ${host} project, start a thread and paste it as the branch. Next time this button opens that thread.`;
        return `T3 Code is open and the path is copied. In the ${host} environment, add it as a project and start a thread. Next time this button opens that thread.`;
      },
      reject: () => ({ state: "error", message: "T3 Code couldn't be opened." }),
      resultSuccessMs: null,
    },
  );

  return (
    <div className="mb-2 flex min-w-0 flex-col gap-1.5">
      <Button
        variant="outline"
        size="sm"
        state={open.buttonState}
        loadingLabel="Opening…"
        successLabel="Opened"
        icon={info?.icon ? <img src={info.icon} alt="" draggable={false} className="size-4 rounded-[4px]" /> : undefined}
        onClick={() => void open.run()}
        disabled={!installed || !reachable}
        className="w-full"
      >
        {installed ? `Open in T3 Code on ${host}` : "T3 Code isn't installed"}
      </Button>
      {!reachable && <ResultLine state="warning" message={`Can't reach ${host} right now, so there's nothing to open yet.`} />}
      {reachable && <ResultLine className="empty:hidden" variant="filled" state={open.state} message={open.message} />}
    </div>
  );
}
