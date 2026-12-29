import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, View } from "react-native";
import { Field } from "../src/Field";
import { wakeStore } from "../src/pair";
import { color, font } from "../src/theme";
import { Card, Dock, DockLine, Headline, Key, Keys, RoundButton, Scenery, Text, TopBar } from "../src/ui";
import { triggerWake } from "../src/wake";

const STEPS = [
  "In Voice Monkey, sign in with your Amazon account and add a Routine Trigger. Call it “Wake PC” and copy its ID.",
  "In API Tokens, create a token called “Elsewhere” and copy it.",
  "In the Alexa app, open the routine that wakes your PC, or make one. Under When, choose Smart Home, Voice Monkey, then Wake PC.",
  "Paste the ID and the token below.",
];

/** The PC can't hear the phone while it sleeps, so Alexa wakes it from home. */
export default function Wake() {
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
      <TopBar name="Wake with Alexa" action={<RoundButton label="Back" icon={<ChevronLeft size={22} color={color.onDark} />} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18, paddingBottom: 12 }}>
          <Headline text="Wake it." detail="A sleeping PC can't hear this phone. A free service called Voice Monkey asks Alexa to run your wake routine instead." />
          <Card style={{ marginHorizontal: 16, padding: 18, gap: 14 }}>
            {STEPS.map((step, i) => (
              <View key={step} style={{ flexDirection: "row", gap: 12 }}>
                <Text style={{ width: 16, fontFamily: font.bold, color: color.accent }}>{i + 1}</Text>
                <Text style={{ flex: 1 }}>{step}</Text>
              </View>
            ))}
            <Text accessibilityRole="link" onPress={() => void Linking.openURL("https://app.voicemonkey.io/routines").catch(() => {})} style={{ fontFamily: font.semibold, color: color.accent, paddingVertical: 12, marginVertical: -8, textDecorationLine: "underline" }}>Open Voice Monkey</Text>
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
