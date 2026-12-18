import { isNative } from "../platform";
import { EcartNative } from "./bridge";

export interface TripNote {
  title: string;
  text: string;
  color?: string;
  alert?: boolean;
}

let started = false;
let lastKey = "";

/** Push the ongoing trip to the Android notification, or the tab title and a web notification. */
export async function syncTripAlert(note: TripNote | null): Promise<void> {
  if (!note) {
    document.title = "Ecart";
    lastKey = "";
    if (started) {
      started = false;
      if (isNative) await EcartNative.endTrip().catch(() => undefined);
    }
    return;
  }
  document.title = `${note.title} · Ecart`;
  const key = `${note.title}|${note.text}|${note.alert ? 1 : 0}`;
  if (key === lastKey) return;
  lastKey = key;
  if (isNative) {
    try {
      if (!started) {
        const perm = await EcartNative.requestTripPermission();
        if (!perm.granted) return;
        await EcartNative.startTrip({ title: note.title, text: note.text, color: note.color });
        started = true;
        if (note.alert) await EcartNative.updateTrip({ title: note.title, text: note.text, color: note.color, alert: true });
        return;
      }
      await EcartNative.updateTrip({ title: note.title, text: note.text, color: note.color, alert: !!note.alert });
    } catch {
      /* The installed APK may predate trip notifications. The in-app pill still works. */
    }
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(note.title, { body: note.text, tag: "ecart-trip", silent: !note.alert });
  } catch {
    /* Safari and insecure origins throw. The document title still updates. */
  }
}

export async function ensureTripPermission(): Promise<boolean> {
  if (isNative) {
    try {
      const perm = await EcartNative.requestTripPermission();
      return perm.granted;
    } catch {
      return false;
    }
  }
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  return (await Notification.requestPermission()) === "granted";
}
