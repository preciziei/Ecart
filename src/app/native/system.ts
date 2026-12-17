import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { isNative } from "../platform";
import { EcartNative } from "./bridge";

/** Draw behind the system bars and match the icon contrast to the theme. */
export function syncSystemBars(dark: boolean): void {
  if (!isNative) return;
  void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
  void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => undefined);
}

export function hideSplash(): void {
  if (isNative) void SplashScreen.hide().catch(() => undefined);
}

/** Material You accent (Android 12+), or null when unavailable. */
export async function systemAccent(): Promise<string | null> {
  if (!isNative) return null;
  try {
    const { color } = await EcartNative.getSystemAccent();
    return color && /^#[0-9a-f]{6}$/i.test(color) ? color : null;
  } catch {
    return null;
  }
}
