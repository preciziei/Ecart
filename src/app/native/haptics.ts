import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { isNative } from "../platform";

/** Light tap on native; a no-op on the web. */
export function haptic(strength: "light" | "medium" = "light"): void {
  if (!isNative) return;
  Haptics.impact({ style: strength === "light" ? ImpactStyle.Light : ImpactStyle.Medium }).catch(() => undefined);
}
