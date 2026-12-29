import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Moon, Power as PowerIcon, RotateCcw } from "lucide-react-native";
import { sendPower } from "./check";
import type { Action } from "./state";
import { DockLine, DockText, Key, Keys } from "./ui";

const ACTIONS: { id: Action; label: string; ask: string; icon: typeof Moon }[] = [
  { id: "sleep", label: "Sleep", ask: "Everything stays open.", icon: Moon },
  { id: "restart", label: "Restart", ask: "Windows warns for 30 seconds, then restarts. Agents and dev servers stop.", icon: RotateCcw },
  { id: "shutdown", label: "Shut down", ask: "Windows warns for 30 seconds, then turns off. Turning it back on from far away may not work.", icon: PowerIcon },
];

/** The three power keys, or the question before one of them. */
export function Power({ asking, choose, canWake, onSent }: { asking: Action | null; choose: (next: Action | null) => void; canWake: boolean; onSent: () => void }) {
  const send = useMutation({
    mutationFn: (input: { action: Action; force: boolean }) => sendPower(input.action, input.force),
    onSuccess: (result) => {
      void Haptics.notificationAsync(result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      if (!result.ok) return;
      choose(null);
      onSent();
    },
  });
  const pick = (next: Action | null) => {
    send.reset();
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
        <DockLine>{action.ask}{action.id === "sleep" && !canWake ? " To wake it from here, set up Alexa first." : ""}</DockLine>
        {send.isPending && <DockLine>Checking what it's doing…</DockLine>}
        {reason && <DockLine tone="warning">{`Still running: ${reason}. Doing this now cuts it off.`}</DockLine>}
        {problem && <DockLine tone="danger">{problem}</DockLine>}
      </DockText>
      <Keys>
        <Key label="Cancel" disabled={send.isPending} onPress={() => pick(null)} />
        <Key tone={reason || action.id !== "sleep" ? "danger" : "main"} busy={send.isPending} label={reason ? `${action.label} anyway` : action.label} icon={(ink) => <Icon size={19} color={ink} />} onPress={() => send.mutate({ action: action.id, force: reason !== null })} />
      </Keys>
    </>
  );
}
