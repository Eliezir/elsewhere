import { useId } from "react";
import { TextInput, View } from "react-native";
import { color, font } from "./theme";
import { Text } from "./ui";

/** A labelled text box for the dark panels. */
export function Field({ label, value, onChange, placeholder, secret = false, autoFocus = false }: { label: string; value: string; onChange: (text: string) => void; placeholder?: string; secret?: boolean; autoFocus?: boolean }) {
  const id = useId();
  return (
    <View style={{ gap: 6 }}>
      <Text kind="small" nativeID={id} style={{ color: color.onDarkSoft }}>{label}</Text>
      <TextInput accessibilityLabelledBy={id} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#ffffff8c" autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" secureTextEntry={secret} autoFocus={autoFocus} selectionColor={color.mint}
        style={{ minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: "#ffffff59", backgroundColor: "#0000002e", paddingHorizontal: 14, fontFamily: font.regular, fontSize: 16, color: color.onDark }} />
    </View>
  );
}
