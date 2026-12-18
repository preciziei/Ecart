import { useMemo } from "react";
import { deriveActiveTrip, type ActiveTripView } from "../shared/trip-model";
import { useData, useNow } from "./data";
import { useStore } from "./store";

/** The trip that is running, independent of which screen is open. */
export function useActiveTrip(): ActiveTripView {
  const trip = useStore((s) => s.trip);
  const { snapshot, bundle, index } = useData();
  const now = useNow();
  return useMemo(
    () =>
      deriveActiveTrip({
        trip,
        now,
        vehicles: snapshot ? snapshot.vehicles : null,
        patterns: bundle ? bundle.patterns : null,
        routesById: index ? index.routesById : null,
      }),
    [trip, now, snapshot, bundle, index],
  );
}
