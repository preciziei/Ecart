import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/** JS side of android/.../EcartNativePlugin.java. */
export interface EcartNativePlugin {
  getSystemAccent(): Promise<{ color?: string }>;
  downloadApk(opts: { url: string }): Promise<{ bytes: number }>;
  /** Installs the downloaded APK; downloads `url` first when given. Rejects with "needs_permission" if installs from Ecart are not allowed yet. */
  installApk(opts?: { url?: string }): Promise<{ status: string }>;
  /** Android 13+ notification permission. Older versions resolve granted. */
  requestTripPermission(): Promise<{ granted: boolean }>;
  /** Ongoing trip notification. The foreground service keeps the process alive while the screen is off. */
  startTrip(opts: { title: string; text: string; color?: string }): Promise<void>;
  updateTrip(opts: { title: string; text: string; color?: string; alert?: boolean }): Promise<void>;
  endTrip(): Promise<void>;
  openAppSettings(): Promise<void>;
  addListener(event: "downloadProgress", cb: (e: { percent: number }) => void): Promise<PluginListenerHandle>;
}

export const EcartNative = registerPlugin<EcartNativePlugin>("EcartNative");
