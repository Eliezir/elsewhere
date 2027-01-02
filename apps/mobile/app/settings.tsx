import { router } from "expo-router";
import { ChevronRight, Download, ExternalLink } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { Alert, KeyboardAvoidingView, ScrollView, type View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { canPinWidget, pinWidget, refreshNotification } from "../src/background";
import { LookChoice, NotifyChoice, PartsChoice } from "../src/Choices";
import { usePaper } from "../src/look";
import { native } from "../src/native";
import { autoTailscaleStore, forgetPair, useCanWake } from "../src/pair";
import { openApk, useNewApk, useVersion } from "../src/updates";
import { BackButton, Group, Headline, Press, Row, Scenery, Toggle, TopBar } from "../src/ui";

export default function Settings() {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const canWake = useCanWake();
  const auto = autoTailscaleStore.use() ?? true;
  const [note, setNote] = useState<string | null>(null);
  const [tailscale, setTailscale] = useState("Your private network to the PC");
  const [tile, setTile] = useState("Sleep or wake the PC without opening anything");
  const version = useVersion();
  const apk = useNewApk();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(0);
  const toTop = (view: ComponentRef<typeof View> | null) => view?.measureInWindow((_x, y) => page.current?.scrollTo({ y: scrolled.current + y - insets.top - 84 }));
  const forget = () => Alert.alert("Forget this PC?", "You'll need to scan its pairing code again. What you set up to wake it is removed too.", [
    { text: "Cancel", style: "cancel" },
    { text: "Forget", style: "destructive", onPress: () => void forgetPair().then(() => refreshNotification()).then(() => router.replace("/pair")) },
  ]);
  return (
    <Scenery dim>
      <TopBar name="Elsewhere" action={<BackButton />} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView ref={page} onScroll={({ nativeEvent }) => { scrolled.current = nativeEvent.contentOffset.y; }} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 22, paddingBottom: insets.bottom + 24 }}>
        <Headline text="Settings." />
        <LookChoice toTop={toTop} />
        <NotifyChoice />
        <PartsChoice />
        <Group title="From far away">
          <Press onPress={() => router.push("/wake")}><Row lines={3} first title="Wake the PC" detail={canWake ? "Set up" : "Choose what wakes it: a home helper or Alexa"} end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>
          {native && <Press role="switch" selected={auto} onPress={() => void autoTailscaleStore.save(!auto)}><Row lines={3} titleLines={2} title="Turn Tailscale on by itself" detail="When you open Elsewhere and it's off" end={<Toggle on={auto} />} /></Press>}
          {native && <Press onPress={() => native?.openTailscale() || setTailscale("It isn't on this phone")}><Row lines={3} title="Open Tailscale" detail={tailscale} end={<ExternalLink size={18} color={paper.textSoft} />} /></Press>}
          {canPinWidget && <Press onPress={() => void pinWidget().then((ok) => setNote(ok ? null : "This launcher can't add it from here. Hold the home screen and choose Widgets."))}><Row lines={3} title="Add the widget" detail={note ?? "Resize it on the home screen: it shows more when it's larger"} end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>}
          {native && <Press onPress={() => native?.addTile() || setTile("Pull down the quick settings, tap the pencil, and drag PC in")}><Row lines={3} title="Add to the quick settings" detail={tile} end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>}
        </Group>
        <Group title="This PC">
          <Press onPress={forget}><Row lines={3} first title="Forget this PC" detail="Removes the pairing from this phone" /></Press>
        </Group>
        <Group title="This app">
          <Press onPress={() => router.push("/setup")}><Row lines={3} first title="Tutorial" detail="Choose what you use, then see where everything is" end={<ChevronRight size={20} color={paper.textSoft} />} /></Press>
          {version && <Press onPress={version.press}><Row lines={3} title={version.title} detail={version.detail} /></Press>}
          {apk && <Press onPress={() => openApk(apk)}><Row lines={3} title={`Version ${apk.version} is out`} detail="Download it, open the file and choose Update. The pairing stays" end={<Download size={20} color={paper.textSoft} />} /></Press>}
        </Group>
      </ScrollView>
      </KeyboardAvoidingView>
    </Scenery>
  );
}
