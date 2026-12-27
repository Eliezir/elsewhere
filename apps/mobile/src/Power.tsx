import type { PhonePair } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Moon, Power as PowerIcon, RotateCcw } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { power } from "./api";
import { color } from "./theme";
import { Button, Card, Section, Text } from "./ui";

type Action = "sleep" | "shutdown" | "restart";
const ACTIONS: { id: Action; label: string; ask: string; icon: typeof Moon; done: string }[] = [
  { id: "sleep", label: "Sleep", ask: "Everything stays open. This phone can't wake it: use Alexa or the PC itself.", icon: Moon, done: "Going to sleep." },
  { id: "restart", label: "Restart", ask: "Windows warns for 30 seconds, then restarts. Agents and dev servers stop.", icon: RotateCcw, done: "Restarting in 30 seconds." },
  { id: "shutdown", label: "Shut down", ask: "Windows warns for 30 seconds, then turns off. This phone can't turn it back on.", icon: PowerIcon, done: "Shutting down in 30 seconds." },
];

export function Power({ pair, name, onSent }: { pair: PhonePair; name: string; onSent: () => void }) {
  const [asking, setAsking] = useState<Action | null>(null);
  const send = useMutation({
    mutationFn: (input: { action: Action; force: boolean }) => power(pair, input),
    onSuccess: (result) => {
      void Haptics.notificationAsync(result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      if (result.ok) {
        setAsking(null);
        onSent();
      }
    },
  });
  const action = ACTIONS.find((a) => a.id === asking);
  const busyReason = send.data?.busy ? send.data.reason : null;
  const problem = send.isError ? send.error.message : send.data && !send.data.ok && !send.data.busy ? send.data.error : null;
  const sent = send.data?.ok ? ACTIONS.find((a) => a.id === send.variables?.action)?.done : null;
  const choose = (next: Action | null) => {
    send.reset();
    setAsking(next);
  };
  return (
    <Section title="Power">
      <Card style={{ padding: 14, gap: 12 }}>
        {action ? (
          <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
            <View style={{ gap: 4 }}>
              <Text kind="strong">{`${action.label} ${name}?`}</Text>
              <Text kind="small">{action.ask}</Text>
              {busyReason && <Text kind="small" style={{ color: color.warning }}>{`Still running: ${busyReason}. Doing this now cuts it off.`}</Text>}
              {problem && <Text kind="small" style={{ color: color.danger }}>{problem}</Text>}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button style={{ flex: 1 }} label="Cancel" disabled={send.isPending} onPress={() => choose(null)} />
              <Button style={{ flex: 1.4 }} tone={busyReason || action.id !== "sleep" ? "danger" : "primary"} busy={send.isPending} label={busyReason ? `${action.label} anyway` : action.label}
                onPress={() => send.mutate({ action: action.id, force: busyReason !== null })} />
            </View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {ACTIONS.map(({ id, label, icon: Icon }) => <Button key={id} stacked style={{ flex: 1 }} label={label} icon={<Icon size={18} color={color.accent} />} onPress={() => choose(id)} />)}
            </View>
            {sent && <Text kind="small" accessibilityLiveRegion="polite" style={{ color: color.accent }}>{sent}</Text>}
          </>
        )}
      </Card>
    </Section>
  );
}
