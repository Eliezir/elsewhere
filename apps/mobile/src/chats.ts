import type { PhoneChat, PhoneStatus } from "@vmc/shared/phone";
import { router } from "expo-router";
import { Alert, Linking } from "react-native";

/** Opens in T3 Code's app when it's on this phone, or else on its website. */
export const openChat = ({ link }: PhoneChat) => void Linking.openURL(link).catch(() => Alert.alert("The chat didn't open", "Open T3 Code yourself to find it."));

/** What a tap on an agent does. Null when T3 Code has no chat for it, for example when it runs in a terminal. */
export function tapOf({ id, chats = [] }: PhoneStatus["agents"][number]): (() => void) | null {
  const [only, more] = chats;
  if (!only) return null;
  return more && id ? () => router.push({ pathname: "/chats", params: { id } }) : () => openChat(only);
}
