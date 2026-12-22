import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { Geolocation } from "@capacitor/geolocation";
import { haptic } from "./native/haptics";
import { setTripActive } from "./trip-active";
import { isNative } from "./platform";
import type { SavedTrip } from "../shared/trip";
import type { Detent } from "./sheet";
import { DEFAULT_SEED, type ThemeMode } from "./theme";

export type Lang = "ro" | "en";

export interface Preset {
  id: string;
  name: string;
  routes: string[];
}

const MAX_RECENTS = 8;

export interface Me {
  lat: number;
  lon: number;
  accuracy: number;
}

/** Boarding stop and destination for the active trip. Survives navigation and a reload. */
export type Trip = SavedTrip;

/** A place the rider pinned, or the place they are currently routing to. */
export interface PlacePoint {
  name: string;
  lat: number;
  lon: number;
  stopId?: string;
}

export interface PinnedPlace extends PlacePoint {
  slot: "home" | "work";
}

interface State {
  /* ---- persisted preferences and personal data ---- */
  selected: string[];
  presets: Preset[];
  favorites: string[];
  recentStops: string[];
  seed: string;
  mode: ThemeMode;
  lang: Lang;
  /** Download and install app updates without asking first (native only). */
  autoInstall: boolean;
  /** Show the vehicle-photo coverage list in settings. */
  devOptions: boolean;
  /** Draw vehicles parked on the garage routes (65 trams, 59 buses). Off by default. */
  showGarage: boolean;
  /** Draw vehicles whose route id is missing from the timetable (Tranzy uses 75). Off by default. */
  showUnknown: boolean;
  /** List lines that currently have no vehicles. Off by default. */
  showIdleLines: boolean;
  /** Frame a line, stop, vehicle, or station. With nothing selected, a closed sheet flies to your position. On by default. */
  autoPan: boolean;
  /** Home and work, shown in search and under Saved. */
  places: PinnedPlace[];
  /** Ongoing notification and get-off alert while a trip is active. */
  tripNotify: boolean;
  /** Hide the architecture-migration notice on later launches. */
  hideArchNotice: boolean;
  hydrated: boolean;

  toggleRoute: (id: string) => void;
  setSelected: (ids: string[]) => void;
  clearSelected: () => void;
  savePreset: (name: string) => void;
  deletePreset: (id: string) => void;
  restorePresets: (list: Preset[]) => void;
  toggleFavorite: (stopId: string) => void;
  pushRecent: (stopId: string) => void;
  removeRecent: (stopId: string) => void;
  clearRecents: () => void;
  restoreRecents: (list: string[]) => void;
  setSeed: (hex: string) => void;
  setMode: (m: ThemeMode) => void;
  setLang: (l: Lang) => void;
  setAutoInstall: (b: boolean) => void;
  setDevOptions: (b: boolean) => void;
  setShowGarage: (b: boolean) => void;
  setShowUnknown: (b: boolean) => void;
  setShowIdleLines: (b: boolean) => void;
  setAutoPan: (b: boolean) => void;
  setPlace: (p: PinnedPlace) => void;
  clearPlace: (slot: PinnedPlace["slot"]) => void;
  setTripNotify: (b: boolean) => void;
  setHideArchNotice: (b: boolean) => void;

  /* ---- session only ---- */
  dark: boolean;
  follow: string | null;
  /**
   * Phone sheet detent: small or big. Neither covers the map.
   * On desktop, collapsed hides the side panel; small and big both show it.
   */
  panel: Detent;
  /** Phone sheet is showing the trip instead of the current page. */
  tripSheet: boolean;
  /** UI seed override for the current screen or trip. Not persisted. */
  uiAccent: string | null;
  /** Map seed override for the current screen or trip. Not persisted. */
  mapAccent: string | null;
  /** Station whose stops are shown ungrouped on the map. Cleared when the tab changes. */
  openStation: string | null;
  setOpenStation: (id: string | null) => void;
  trip: Trip | null;
  /** Place the rider is routing toward. Session only; the trip itself is persisted. */
  destination: PlacePoint | null;
  /** Board at this stop instead of the nearest stop to the rider. */
  originStopId: string | null;
  me: Me | null;
  locating: boolean;
  locError: boolean;
  /** Pixels of the map covered from the bottom by the sheet, the nav bar, and the safe area. */
  sheetPad: number;
  /** The phone sheet is following a finger, so the locate button should not ease. */
  sheetDragging: boolean;
  /** Pixels of the map covered from the top by the search bar, trip bar, or status. */
  topPad: number;
  setDark: (d: boolean) => void;
  setFollow: (id: string | null) => void;
  setUiAccent: (hex: string | null) => void;
  setMapAccent: (hex: string | null) => void;
  /** Keep the map camera on this vehicle until the rider pans. */
  startFollow: (id: string) => void;
  setPanel: (d: Detent) => void;
  setTripSheet: (b: boolean) => void;
  setTrip: (trip: Trip | null) => void;
  /** Start tracking a vehicle. The trip stays up while the rider uses the rest of the app. */
  beginTrip: (trip: Pick<Trip, "vehicleId"> & Partial<Pick<Trip, "patternKey" | "from" | "to">>) => void;
  patchTrip: (partial: Partial<Trip>) => void;
  endTrip: () => void;
  setDestination: (dest: PlacePoint | null) => void;
  setOriginStopId: (id: string | null) => void;
  setMe: (me: Me | null) => void;
  setLocating: (b: boolean) => void;
  setLocError: (b: boolean) => void;
  setSheetPad: (px: number) => void;
  setSheetDragging: (b: boolean) => void;
  setTopPad: (px: number) => void;
}

function browserLang(): Lang {
  return typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en") ? "en" : "ro";
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      selected: [],
      presets: [],
      favorites: [],
      recentStops: [],
      seed: DEFAULT_SEED,
      mode: "system",
      lang: browserLang(),
      autoInstall: true,
      devOptions: false,
      showGarage: false,
      showUnknown: false,
      showIdleLines: false,
      autoPan: true,
      places: [],
      tripNotify: true,
      hideArchNotice: false,
      hydrated: false,

      toggleRoute: (id) => {
        haptic();
        set((s) => ({ selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] }));
      },
      setSelected: (ids) => set({ selected: [...new Set(ids)] }),
      clearSelected: () => set({ selected: [] }),
      savePreset: (name) =>
        set((s) =>
          s.selected.length === 0
            ? s
            : {
                presets: [
                  ...s.presets.filter((p) => p.name !== name),
                  { id: crypto.randomUUID(), name: name.trim() || "Preset", routes: s.selected },
                ],
              },
        ),
      deletePreset: (id) => set((s) => ({ presets: s.presets.filter((p) => p.id !== id) })),
      restorePresets: (list) => set({ presets: list }),
      toggleFavorite: (stopId) => {
        haptic();
        set((s) => ({
          favorites: s.favorites.includes(stopId) ? s.favorites.filter((x) => x !== stopId) : [...s.favorites, stopId],
        }));
      },
      pushRecent: (stopId) =>
        set((s) => ({ recentStops: [stopId, ...s.recentStops.filter((x) => x !== stopId)].slice(0, MAX_RECENTS) })),
      removeRecent: (stopId) => set((s) => ({ recentStops: s.recentStops.filter((x) => x !== stopId) })),
      clearRecents: () => set({ recentStops: [] }),
      restoreRecents: (list) => set({ recentStops: list.slice(0, MAX_RECENTS) }),
      setSeed: (seed) => set({ seed }),
      setMode: (mode) => set({ mode }),
      setLang: (lang) => set({ lang }),
      setAutoInstall: (autoInstall) => set({ autoInstall }),
      setDevOptions: (devOptions) => set({ devOptions }),
      setShowGarage: (showGarage) => set({ showGarage }),
      setShowUnknown: (showUnknown) => set({ showUnknown }),
      setShowIdleLines: (showIdleLines) => set({ showIdleLines }),
      setAutoPan: (autoPan) => set({ autoPan }),
      setPlace: (place) => set((s) => ({ places: [...s.places.filter((p) => p.slot !== place.slot), place] })),
      clearPlace: (slot) => set((s) => ({ places: s.places.filter((p) => p.slot !== slot) })),
      setTripNotify: (tripNotify) => set({ tripNotify }),
      setHideArchNotice: (hideArchNotice) => set({ hideArchNotice }),

      dark: false,
      follow: null,
      panel: "small",
      tripSheet: false,
      uiAccent: null,
      mapAccent: null,
      openStation: null,
      setOpenStation: (openStation) => set({ openStation }),
      trip: null,
      destination: null,
      originStopId: null,
      me: null,
      locating: false,
      locError: false,
      sheetPad: 0,
      sheetDragging: false,
      topPad: 0,
      setDark: (dark) => set({ dark }),
      setFollow: (follow) => set({ follow }),
      setUiAccent: (uiAccent) => set({ uiAccent }),
      setMapAccent: (mapAccent) => set({ mapAccent }),
      startFollow: (id) => {
        haptic();
        set({ follow: id });
      },
      setPanel: (panel) => set({ panel }),
      setTripSheet: (tripSheet) => set({ tripSheet }),
      setTrip: (trip) => {
        setTripActive(trip != null);
        set({ trip });
      },
      beginTrip: (trip) => {
        haptic();
        setTripActive(true);
        set({
          follow: null,
          panel: "small",
          tripSheet: true,
          trip: {
            vehicleId: trip.vehicleId,
            patternKey: trip.patternKey ?? null,
            from: trip.from ?? null,
            to: trip.to ?? null,
            startedAt: Date.now(),
            missingSince: null,
            arrivedAt: null,
          },
        });
        requestLocation();
      },
      patchTrip: (partial) => set((s) => (s.trip ? { trip: { ...s.trip, ...partial } } : s)),
      endTrip: () => {
        setTripActive(false);
        set((s) => ({
          trip: null,
          tripSheet: false,
          follow: s.trip && s.follow === s.trip.vehicleId ? null : s.follow,
        }));
      },
      setDestination: (destination) => set({ destination }),
      setOriginStopId: (originStopId) => set({ originStopId }),
      setMe: (me) => set({ me }),
      setLocating: (locating) => set({ locating }),
      setLocError: (locError) => set({ locError }),
      setSheetPad: (sheetPad) => set((s) => (s.sheetPad === sheetPad ? s : { sheetPad })),
      setSheetDragging: (sheetDragging) => set({ sheetDragging }),
      setTopPad: (topPad) => set({ topPad }),
    }),
    {
      name: "ecart-prefs",
      // Preferences are tiny and must survive an immediate reload, so they use synchronous localStorage.
      // IndexedDB is reserved for the large static bundle and the last live snapshot.
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        selected: s.selected,
        presets: s.presets,
        favorites: s.favorites,
        recentStops: s.recentStops,
        seed: s.seed,
        mode: s.mode,
        lang: s.lang,
        autoInstall: s.autoInstall,
        devOptions: s.devOptions,
        showGarage: s.showGarage,
        showUnknown: s.showUnknown,
        showIdleLines: s.showIdleLines,
        autoPan: s.autoPan,
        places: s.places,
        tripNotify: s.tripNotify,
        hideArchNotice: s.hideArchNotice,
        trip: s.trip,
      }),
      onRehydrateStorage: () => (state) => {
        // localStorage hydration finishes while `useStore` is still initializing, so defer the writes.
        queueMicrotask(() => {
          const trip = state?.trip;
          if (trip && (typeof trip.startedAt !== "number" || !trip.vehicleId)) useStore.setState({ trip: null });
          else setTripActive(!!trip?.vehicleId);
          useStore.setState({ hydrated: true });
        });
      },
    },
  ),
);

/* ---------- geolocation ---------- */

let stopWatch: (() => void) | null = null;

export function requestLocation(onFirst?: (me: Me) => void): void {
  const { setMe, setLocating, setLocError } = useStore.getState();
  if (!isNative && !("geolocation" in navigator)) return;
  setLocating(true);
  setLocError(false);
  let first = true;
  const ok = (c: { latitude: number; longitude: number; accuracy: number }) => {
    const me = { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy };
    setMe(me);
    setLocError(false);
    setLocating(false);
    if (first) {
      first = false;
      onFirst?.(me);
    }
  };
  const fail = () => {
    setLocating(false);
    setLocError(true);
  };
  stopWatch?.();
  stopWatch = null;
  const opts = { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 };
  if (isNative) {
    // The Capacitor plugin shows Android's own permission dialog.
    let cancelled = false;
    let id: string | null = null;
    stopWatch = () => {
      cancelled = true;
      if (id) void Geolocation.clearWatch({ id });
    };
    void Geolocation.requestPermissions()
      .then(() =>
        Geolocation.watchPosition(opts, (pos, err) => {
          if (pos) ok(pos.coords);
          else if (err) fail();
        }),
      )
      .then((watch) => {
        id = watch;
        if (cancelled) void Geolocation.clearWatch({ id: watch });
      })
      .catch(fail);
    return;
  }
  const wid = navigator.geolocation.watchPosition((pos) => ok(pos.coords), fail, opts);
  stopWatch = () => navigator.geolocation.clearWatch(wid);
}
