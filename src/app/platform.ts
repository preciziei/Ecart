import { Capacitor } from "@capacitor/core";

/** True inside the Capacitor Android shell, false in a browser or installed PWA. */
export const isNative = Capacitor.isNativePlatform();

/** Prefix for API calls. Empty on the web (same origin); the Worker URL in the native build (VITE_API_BASE). */
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? "";

/** Public web address, used for share links (location.origin is https://localhost inside the app). */
export const PUBLIC_URL = "https://ecart.mecanica.workers.dev";

/** GitHub repository that publishes APK releases. */
export const REPO = "preciziei/Ecart";
