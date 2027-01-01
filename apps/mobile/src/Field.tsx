import { useId } from "react";
import { TextInput, View } from "react-native";
import { usePaper } from "./look";
import { font } from "./theme";
import { Text } from "./ui";

/** A labelled text box. */
export function Field({ label, value, onChange, placeholder, secret = false, autoFocus = false, onFocus }: { label: string; value: string; onChange: (text: string) => void; placeholder?: string; secret?: boolean; autoFocus?: boolean; onFocus?: () => void }) {
  const id = useId();
  const paper = usePaper();
  return (
    <View style={{ gap: 6 }}>
      <Text kind="small" nativeID={id}>{label}</Text>
      <TextInput accessibilityLabelledBy={id} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={paper.textSoft} autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" secureTextEntry={secret} autoFocus={autoFocus} onFocus={onFocus} selectionColor={paper.accent}
        style={{ minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: `${paper.text}99`, backgroundColor: `${paper.text}0d`, paddingHorizontal: 14, fontWeight: font.regular, fontSize: 16, color: paper.text }} />
    </View>
  );
}
