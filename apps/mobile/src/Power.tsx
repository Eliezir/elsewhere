import { FINISH_MINUTES } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Hourglass, Moon, Power as PowerIcon, RotateCcw, ChevronRight } from "lucide-react-native";
import { sendPower, shutDownWhenFinished } from "./check";
import { usePaper } from "./look";
import type { Action } from "./state";
import { DockLine, DockText, Key, Keys, Press, Row } from "./ui";

const ACTIONS: { id: Action; label: string; ask: string; icon: typeof Moon }[] = [
  { id: "sleep", label: "Sleep", ask: "Everything stays open.", icon: Moon },
  { id: "restart", label: "Restart", ask: "Windows warns for 30 seconds, then restarts. Agents and dev servers stop.", icon: RotateCcw },
  { id: "shutdown", label: "Shut down", ask: "Windows warns for 30 seconds, then turns off.", icon: PowerIcon },
];

/** How the PC comes back. After a restart it does by itself. */
function backOn(action: Action, canWake: boolean): string {
  if (action === "restart") return "";
  if (canWake) return action === "shutdown" ? " You can turn it on again from here." : "";
  return ` To ${action === "sleep" ? "wake it" : "turn it on again"} from here, first choose what wakes it, in Settings.`;
}

/** The three power keys, or the question before one of them. */
export function Power({ asking, choose, canWake, canFinish, onSent }: { /** The PC can wait for everything to finish, and isn't doing that yet. */ canFinish: boolean; asking: Action | null; choose: (next: Action | null) => void; canWake: boolean; onSent: () => void }) {
  const paper = usePaper();
  const send = useMutation({
    mutationFn: (input: { action: Action; force: boolean }) => sendPower(input.action, input.force),
    onSuccess: (result) => {
      void Haptics.notificationAsync(result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      if (!result.ok) return;
      choose(null);
      onSent();
    },
  });
  const finish = useMutation({
    mutationFn: () => shutDownWhenFinished(true),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      choose(null);
      onSent();
    },
  });
  const pick = (next: Action | null) => {
    send.reset();
    finish.reset();
    choose(next);
  };
  const action = ACTIONS.find((a) => a.id === asking);
  if (!action) return <Keys>{ACTIONS.map(({ id, label, icon: Icon }, i) => <Key key={id} stacked tone={i === 0 ? "main" : "plain"} label={label} icon={(ink) => <Icon size={20} color={ink} />} onPress={() => pick(id)} />)}</Keys>;

  const reason = send.data?.busy ? send.data.reason : null;
  const problem = send.isError ? send.error.message : send.data && !send.data.ok && !send.data.busy ? send.data.error : null;
  const Icon = action.icon;
  return (
    <>
      <DockText title={`${action.label} now?`}>
        <DockLine>{action.ask}{backOn(action.id, canWake)}</DockLine>
        {send.isPending && <DockLine>Checking what it's doing…</DockLine>}
        {reason && <DockLine tone="warning">{`Still running: ${reason}. Doing this now cuts it off.`}</DockLine>}
        {problem && <DockLine tone="danger">{problem}</DockLine>}
        {finish.isError && <DockLine tone="danger">{finish.error.message}</DockLine>}
      </DockText>
      {action.id === "shutdown" && canFinish && (
        <Press disabled={send.isPending || finish.isPending} onPress={() => finish.mutate()}>
          <Row lines={2} first icon={<Hourglass size={20} color={paper.accent} />} title={finish.isPending ? "Telling your PC…" : "When everything finishes"} detail={`Not now, but once no agent or build has run for ${FINISH_MINUTES} minutes`} end={<ChevronRight size={20} color={paper.textSoft} />} />
        </Press>
      )}
      <Keys>
        <Key label="Cancel" disabled={send.isPending || finish.isPending} onPress={() => pick(null)} />
        <Key tone={reason || action.id !== "sleep" ? "danger" : "main"} busy={send.isPending} disabled={finish.isPending} label={reason ? `${action.label} anyway` : action.label} icon={(ink) => <Icon size={19} color={ink} />} onPress={() => send.mutate({ action: action.id, force: reason !== null })} />
      </Keys>
    </>
  );
}
