/**
 * The web build is only a layout preview: it has no widget, notification or background check.
 * Keep the same extension as background.android.tsx: Metro tries every `.ts` before any `.tsx`, so a `.ts` here would replace it on Android.
 */
export const canPinWidget = false;
export async function startBackground(): Promise<void> {}
export async function pinWidget(): Promise<boolean> { return false; }
export async function askToNotify(): Promise<boolean> { return true; }
export async function refreshNotification(): Promise<void> {}
export async function seeOff(): Promise<void> {}
