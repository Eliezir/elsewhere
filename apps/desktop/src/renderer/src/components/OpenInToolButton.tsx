import type { ToolInfo } from "@vmc/shared";
import type { Worktree } from "@/data/types";
import { toolFor, type Origin } from "@/lib/origin";
import { ResultLine, useAction } from "@/components/ui";
import { Button } from "./controls";

interface OpenInToolButtonProps {
  tree: Worktree;
  origin: Origin;
  tools: Record<"conductor" | "t3code", ToolInfo> | undefined;
  threadTitle: string | null;
}

export function OpenInToolButton({ tree, origin, tools, threadTitle }: OpenInToolButtonProps) {
  const tool = toolFor(origin);
  const name = tool === "conductor" ? "Conductor" : "T3 Code";
  const open = useAction(
    async () => {
      if (tool === null) throw new Error("No tool to open.");
      return window.api.openInTool({ tool, path: tree.path });
    },
    {
      loadingMessage: `Opening ${name}…`,
      resolve: (result) => {
        if (!result.ok) return { state: "error", message: result.error ?? `${name} couldn't be opened.` };
        if (tool === "conductor") return `Conductor is open. Select the workspace “${tree.name}” in its sidebar. Conductor can't be pointed at one directly.`;
        if (result.opened === "thread") return `Opened its thread${threadTitle ? `: ${threadTitle}` : ""}.`;
        return "T3 Code is open. It has no thread for this worktree yet.";
      },
      reject: () => ({ state: "error", message: `${name} couldn't be opened.` }),
      resultSuccessMs: null,
    },
  );
  if (tool === null) return null;

  const info = tools?.[tool];
  const installed = info?.installed ?? false;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Button
        variant="outline"
        size="sm"
        state={open.buttonState}
        loadingLabel="Opening…"
        successLabel="Opened"
        icon={info?.icon ? <img src={info.icon} alt="" draggable={false} className="size-4 rounded-[4px]" /> : undefined}
        onClick={() => void open.run()}
        disabled={!installed}
        className="w-full"
      >
        {installed ? `Open in ${name}` : `${name} isn't installed`}
      </Button>
      <ResultLine className="empty:hidden" state={open.state} message={open.message} />
    </div>
  );
}
