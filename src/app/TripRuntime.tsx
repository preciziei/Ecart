import { useEffect, useRef } from "react";
import { tripShouldEnd } from "../shared/trip";
import { useNow } from "./data";
import { translate } from "./i18n";
import { ETA_NOW_SEC, fmtEta } from "./lib/format";
import { syncTripAlert, type TripNote } from "./native/trip-notify";
import { useStore } from "./store";
import { useActiveTrip } from "./trip-state";
import type { ActiveTripView } from "../shared/trip-model";

function noteFor(view: ActiveTripView, lang: "ro" | "en"): TripNote {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars);
  const route = view.route;
  const title = route ? `${t("line")} ${route.short}` : t("activeTrip");
  const p = view.progress;
  let text = t("pickStart");
  if (view.missing) text = t("tripMissing");
  else if (p?.phase === "alight") text = t("getOffNext");
  else if (p?.phase === "arrived") text = t("arrived");
  else if (p?.phase === "riding") text = t("getOffIn", { n: p.stopsToDest, t: p.secsToDest != null ? fmtEta(p.secsToDest, t("now")) : "–" });
  else if (p?.phase === "waiting") {
    const due = p.secsToBoard != null && p.secsToBoard < ETA_NOW_SEC;
    text = due ? t("boardNow") : t("boardInShort", { t: p.secsToBoard != null ? fmtEta(p.secsToBoard, t("now")) : "–" });
  }
  else if (p?.phase === "passed") text = t("missedStop");
  return {
    title: p?.phase === "alight" ? t("getOffAlert") : title,
    text,
    color: route ? `#${route.color.replace("#", "")}` : undefined,
    alert: p?.phase === "alight",
  };
}

/**
 * One place that expires a trip and mirrors it to the notification.
 * Mounted once, so those effects do not run per screen.
 */
export function TripRuntime() {
  const now = useNow();
  const view = useActiveTrip();
  const lang = useStore((s) => s.lang);
  const tripNotify = useStore((s) => s.tripNotify);
  const alerted = useRef<string | null>(null);

  useEffect(() => {
    const trip = useStore.getState().trip;
    if (!trip) return;
    const wall = Date.now();
    const { patchTrip, endTrip } = useStore.getState();
    if (view.missing) {
      const missingSince = trip.missingSince ?? wall;
      if (tripShouldEnd({ phase: null, arrivedAt: null, missingSince, now: wall })) {
        endTrip();
        return;
      }
      if (trip.missingSince == null) patchTrip({ missingSince });
      return;
    }
    if (trip.missingSince != null) patchTrip({ missingSince: null });
    if (!trip.patternKey && view.pattern) patchTrip({ patternKey: view.pattern.key });
    const phase = view.progress?.phase ?? null;
    if (phase === "arrived") {
      const arrivedAt = trip.arrivedAt ?? wall;
      if (tripShouldEnd({ phase, arrivedAt, missingSince: null, now: wall })) {
        endTrip();
        return;
      }
      if (trip.arrivedAt == null) patchTrip({ arrivedAt });
    } else if (trip.arrivedAt != null) {
      patchTrip({ arrivedAt: null });
    }
  }, [now, view.missing, view.progress?.phase, view.pattern?.key, view.trip]);

  useEffect(() => {
    if (!view.trip || !tripNotify) {
      alerted.current = null;
      void syncTripAlert(null);
      return;
    }
    const note = noteFor(view, lang);
    const key = view.trip.vehicleId;
    const alert = view.progress?.phase === "alight" && alerted.current !== key;
    if (view.progress?.phase === "alight") alerted.current = key;
    else alerted.current = null;
    void syncTripAlert({ ...note, alert });
  }, [view, tripNotify, lang]);

  return null;
}
