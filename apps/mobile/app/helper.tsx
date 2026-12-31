import { checkHelper, parseHelperLink, type HelperPair } from "@vmc/shared/helper";
import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { ScanLine } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { refreshNotification } from "../src/background";
import { Field } from "../src/Field";
import { usePaper } from "../src/look";
import { helperStore } from "../src/pair";
import { font } from "../src/theme";
import { BackButton, Card, Dock, DockLine, DockText, Headline, Key, Keys, Scenery, Text, TopBar } from "../src/ui";
import { useScanner } from "../src/useScanner";

const STEPS = [
  "Pick a computer that stays on at home, like an old laptop or a mini PC. It can't be the PC you want to wake.",
  "Install Elsewhere and Tailscale on it, and sign in to the same Tailscale account as this phone.",
  "There, open Settings, PC & Peripherals, Home helper, and turn it on.",
  "Press Show code there, then scan it here.",
];

/** Opened by the choice on the wake screen and by elsewhere://helper links. A link never saves by itself: it only fills this screen. */
export default function Helper() {
  const paper = usePaper();
  const link = useLocalSearchParams<{ host?: string; port?: string; token?: string }>();
  const saved = helperStore.use();
  const [code, setCode] = useState("");
  const [dropped, setDropped] = useState(false);
  const { scanned, problem: scanProblem, pasting, paste, scan, reset } = useScanner(parseHelperLink, "That isn't a home helper code.");
  const linked = link.host && !dropped ? parseHelperLink(`elsewhere://helper?host=${link.host}&port=${link.port}&token=${link.token}`) : null;
  const pasted = parseHelperLink(code);
  const found = scanned ?? pasted ?? linked;
  const problem = scanProblem ?? (code.trim() !== "" && !pasted ? "This isn't a home helper link." : null);
  const forget = () => {
    reset();
    setCode("");
    setDropped(true);
  };
  const add = useMutation({
    mutationFn: async (next: HelperPair) => {
      const name = await checkHelper(next);
      await helperStore.save(next);
      return name;
    },
    onSuccess: () => {
      forget();
      // Its button can wake the PC now.
      void refreshNotification();
    },
  });
  const cancel = () => {
    add.reset();
    forget();
  };
  const remove = async () => {
    await helperStore.clear();
    add.reset();
    void refreshNotification();
  };
  return (
    <Scenery scene="dawn" dim>
      <TopBar name="Home helper" action={<BackButton />} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18, paddingBottom: 12 }}>
          <Headline text={found ? "Found it." : saved ? "Ready." : "Add a helper."} detail={found?.host ?? (saved ? `The computer at ${saved.host} wakes your PC. It has to be on, and Tailscale has to be on here.` : "A computer that stays on at home can wake your PC for you, from anywhere.")} />
          {!found && !saved && (
            <Card style={{ marginHorizontal: 16, padding: 18, gap: 14 }}>
              {STEPS.map((step, i) => (
                <View key={step} style={{ flexDirection: "row", gap: 12 }}>
                  <Text style={{ width: 16, fontFamily: font.bold, color: paper.accent }}>{i + 1}</Text>
                  <Text style={{ flex: 1 }}>{step}</Text>
                </View>
              ))}
            </Card>
          )}
        </ScrollView>
        <Dock scene="dawn">
          {found ? (
            <>
              <DockText title="Use this helper?">
                <DockLine>Only if you made this code yourself. This phone will ask that computer to wake your PC.</DockLine>
                {add.isError && <View accessibilityLiveRegion="polite"><DockLine tone="danger">{add.error.message}</DockLine></View>}
              </DockText>
              <Keys><Key label="Cancel" disabled={add.isPending} onPress={cancel} /><Key tone="main" label="Use it" busy={add.isPending} onPress={() => add.mutate(found)} /></Keys>
            </>
          ) : (
            <>
              {(pasting || problem || add.isSuccess) && (
                <View style={{ paddingHorizontal: 6, paddingTop: 6, gap: 8 }}>
                  {pasting && <Field label="Helper link" value={code} onChange={setCode} placeholder="elsewhere://helper?…" secret autoFocus />}
                  {problem && <DockLine tone="danger">{problem}</DockLine>}
                  {add.isSuccess && !problem && <View accessibilityLiveRegion="polite"><DockLine>{`It answered. It wakes ${add.data || "your PC"}.`}</DockLine></View>}
                </View>
              )}
              <Keys>
                {saved && <Key label="Remove" onPress={() => void remove()} />}
                <Key tone="main" grow={1.4} label={saved ? "Scan a new code" : "Scan the code"} icon={(ink) => <ScanLine size={19} color={ink} />} onPress={() => void scan()} />
              </Keys>
              {!pasting && <Keys><Key label="Paste the link" onPress={paste} /></Keys>}
            </>
          )}
        </Dock>
      </KeyboardAvoidingView>
    </Scenery>
  );
}
