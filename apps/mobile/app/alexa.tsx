import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, View } from "react-native";
import { Field } from "../src/Field";
import { usePaper } from "../src/look";
import { wakeStore } from "../src/pair";
import { font } from "../src/theme";
import { BackButton, Card, Dock, DockLine, Headline, Key, Keys, Scenery, Text, TopBar } from "../src/ui";
import { triggerWake } from "@vmc/shared/voice-monkey";

const STEPS = [
  "In the Alexa app, open Skills & Games, then enable the skill called Voice Monkey and link it.",
  "In Voice Monkey, sign in with the same Amazon account and add a Routine Trigger. Call it “Wake PC” and copy its ID.",
  "In API Tokens, create a token called “Elsewhere” and copy it.",
  "In the Alexa app, make a routine. Under When this happens, choose Smart Home, Alexa Voice Monkey v3, VM Routines, then Wake PC.",
  "Under Add action, choose Smart Home, your PC, then Power On. Your PC has to be a Wake-on-LAN device in Alexa. It can show as unresponsive and still work.",
  "Paste the ID and the token below.",
];

/** The PC can't hear the phone while it sleeps, so Alexa wakes it from home. */
export default function Alexa() {
  const paper = usePaper();
  const saved = wakeStore.use();
  const [device, setDevice] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const key = { device: (device ?? saved?.device ?? "").trim(), token: token.trim() || (saved?.token ?? "") };
  const ready = key.device !== "" && key.token !== "";
  const test = useMutation({
    mutationFn: async () => {
      await triggerWake(key);
      await wakeStore.save(key);
    },
    onSuccess: () => setToken(""),
  });
  const remove = async () => {
    await wakeStore.clear();
    setDevice(null);
    setToken("");
    test.reset();
  };
  return (
    <Scenery scene="dawn" dim>
      <TopBar name="Wake with Alexa" action={<BackButton />} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18, paddingBottom: 12 }}>
          <Headline text="Wake it." detail="A sleeping PC can't hear this phone. A free service called Voice Monkey asks Alexa to run your wake routine instead." />
          <Card style={{ marginHorizontal: 16, padding: 18, gap: 14 }}>
            {STEPS.map((step, i) => (
              <View key={step} style={{ flexDirection: "row", gap: 12 }}>
                <Text style={{ width: 16, fontFamily: font.bold, color: paper.accent }}>{i + 1}</Text>
                <Text style={{ flex: 1 }}>{step}</Text>
              </View>
            ))}
            <Text accessibilityRole="link" onPress={() => void Linking.openURL("https://app.voicemonkey.io/routines").catch(() => {})} style={{ fontFamily: font.semibold, color: paper.accent, paddingVertical: 12, marginVertical: -8, textDecorationLine: "underline" }}>Open Voice Monkey</Text>
          </Card>
        </ScrollView>
        <Dock scene="dawn">
          <View style={{ paddingHorizontal: 6, paddingTop: 6, gap: 10 }}>
            <Field label="Trigger ID" value={device ?? saved?.device ?? ""} onChange={(text) => { test.reset(); setDevice(text); }} placeholder="wake-pc-3f7k2" />
            <Field label={saved ? "Token (saved, paste a new one to replace it)" : "Token"} value={token} onChange={(text) => { test.reset(); setToken(text); }} secret />
            {test.isError && <View accessibilityLiveRegion="polite"><DockLine tone="danger">{test.error.message}</DockLine></View>}
            {test.isSuccess && <View accessibilityLiveRegion="polite"><DockLine>Alexa got it. If your routine ran, you're done.</DockLine></View>}
          </View>
          <Keys>
            {saved && <Key label="Remove" disabled={test.isPending} onPress={() => void remove()} />}
            <Key tone="main" grow={1.4} label={test.isSuccess ? "Test again" : "Save and test"} busy={test.isPending} disabled={!ready} onPress={() => test.mutate()} />
          </Keys>
        </Dock>
      </KeyboardAvoidingView>
    </Scenery>
  );
}
