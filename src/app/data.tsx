import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { decodePolyline } from "../shared/geo";
import { clusterStations, type Station } from "../shared/stations";
import { computeStopDest } from "../shared/stopdest";
import type { LiveSnapshot, PatternInfo, RouteInfo, StaticBundle, StopInfo } from "../shared/types";
import { lineColor, norm } from "./lib/format";
import { idbGet, idbSet } from "./lib/idb";
import { API_BASE } from "./platform";
import { getTripActive, subscribeTripActive } from "./trip-active";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: true, refetchOnReconnect: true } },
});

/* ---------- fetching ---------- */

const backoff = (n: number) => Math.min(1000 * 2 ** n, 8000);

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchStatic(version?: string): Promise<StaticBundle> {
  const bundle = await fetchJson<StaticBundle>(`${API_BASE}/api/static${version ? `?v=${encodeURIComponent(version)}` : ""}`, 30_000);
  void idbSet("bundle", bundle);
  return bundle;
}

async function loadStatic(): Promise<StaticBundle> {
  return (await idbGet<StaticBundle>("bundle")) ?? fetchStatic();
}

async function fetchLive(): Promise<LiveSnapshot> {
  const snap = await fetchJson<LiveSnapshot>(`${API_BASE}/api/live`, 10_000);
  void idbSet("snapshot", snap);
  return snap;
}

/* ---------- indexes ---------- */

export interface TransitIndex {
  routes: RouteInfo[];
  routesById: Map<string, RouteInfo>;
  stopsById: Map<string, StopInfo>;
  patterns: PatternInfo[];
  patternsByRoute: Map<string, PatternInfo[]>;
  /** Routes serving each stop. */
  stopRoutes: Map<string, Set<string>>;
  /** Direction hint per stop: majority headsign of the dominant flow, otherwise the shared place ahead. Missing when no flow dominates. */
  stopDest: Map<string, string>;
  /** Stops grouped by name and proximity. */
  stations: Station[];
  stationsById: Map<string, Station>;
  /** Station id for each stop id. */
  stationOfStop: Map<string, string>;
}

function buildIndex(b: StaticBundle): TransitIndex {
  const patternsByRoute = new Map<string, PatternInfo[]>();
  const stopRoutes = new Map<string, Set<string>>();
  for (const p of b.patterns) {
    const list = patternsByRoute.get(p.routeId);
    if (list) list.push(p);
    else patternsByRoute.set(p.routeId, [p]);
    for (const s of p.stops) {
      let set = stopRoutes.get(s);
      if (!set) stopRoutes.set(s, (set = new Set()));
      set.add(p.routeId);
    }
  }
  const routes = b.routes.map((r) => ({ ...r, color: lineColor(r) }));
  const stations = clusterStations(b.stops, norm);
  const stationOfStop = new Map<string, string>();
  for (const st of stations) for (const sid of st.stops) stationOfStop.set(sid, st.id);
  return {
    stations,
    stationsById: new Map(stations.map((s) => [s.id, s])),
    stationOfStop,
    routes,
    routesById: new Map(routes.map((r) => [r.id, r])),
    stopsById: new Map(b.stops.map((s) => [s.id, s])),
    patterns: b.patterns,
    patternsByRoute,
    stopRoutes,
    stopDest: computeStopDest(b.stops, b.patterns, norm),
  };
}

const shapeCache = new Map<string, [number, number][]>();
/** Decoded shape points [lat, lon] for a pattern. Cached per bundle version. */
export function patternShape(bundle: StaticBundle, p: PatternInfo): [number, number][] {
  const key = `${bundle.version}:${p.id}`;
  let pts = shapeCache.get(key);
  if (!pts) {
    if (shapeCache.size > 600) shapeCache.clear();
    shapeCache.set(key, (pts = decodePolyline(p.shape)));
  }
  return pts;
}

/* ---------- context ---------- */

export interface DataState {
  bundle: StaticBundle | null;
  index: TransitIndex | null;
  snapshot: LiveSnapshot | null;
  /** When the client last received a snapshot, ms. */
  receivedAt: number;
  error: boolean;
  fetching: boolean;
  /** True until the first static bundle is available. */
  loading: boolean;
  refetch: () => void;
}

const Ctx = createContext<DataState | null>(null);

export function useData(): DataState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData outside DataProvider");
  return v;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const staticQ = useQuery({
    queryKey: ["static"],
    queryFn: loadStatic,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 4,
    retryDelay: backoff,
  });

  const tripOn = useSyncExternalStore(subscribeTripActive, getTripActive, () => false);
  const liveQ = useQuery({
    queryKey: ["live"],
    queryFn: fetchLive,
    refetchInterval: (q) => (q.state.status === "error" ? 30_000 : 10_000),
    // A running trip keeps polling when the tab is in the background.
    refetchIntervalInBackground: tripOn,
    staleTime: 5_000,
    retry: 2,
    retryDelay: backoff,
  });

  // Show the last snapshot immediately on a cold start, marked as old.
  useEffect(() => {
    void idbGet<LiveSnapshot>("snapshot").then((snap) => {
      if (snap && !qc.getQueryData(["live"])) qc.setQueryData(["live"], snap, { updatedAt: snap.at });
    });
  }, [qc]);

  // The server bumps the bundle version after its daily refresh: fetch the new one once.
  const requested = useRef<string | null>(null);
  const snapshot = liveQ.data ?? null;
  const bundle = staticQ.data ?? null;
  useEffect(() => {
    if (!snapshot || !bundle || snapshot.bundle === bundle.version || requested.current === snapshot.bundle) return;
    requested.current = snapshot.bundle;
    fetchStatic(snapshot.bundle)
      .then((b) => qc.setQueryData(["static"], b))
      .catch(() => {
        requested.current = null;
      });
  }, [snapshot, bundle, qc]);

  const index = useMemo(() => (bundle ? buildIndex(bundle) : null), [bundle]);

  const value = useMemo<DataState>(
    () => ({
      bundle,
      index,
      snapshot,
      receivedAt: liveQ.dataUpdatedAt,
      error: liveQ.isError || staticQ.isError,
      fetching: liveQ.isFetching,
      loading: !bundle,
      refetch: () => void liveQ.refetch(),
    }),
    [bundle, index, snapshot, liveQ.dataUpdatedAt, liveQ.isError, liveQ.isFetching, staticQ.isError, liveQ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/* ---------- small hooks ---------- */

const listeners = new Set<() => void>();
let nowValue = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeNow(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    nowValue = Date.now();
    timer = setInterval(() => {
      nowValue = Date.now();
      listeners.forEach((l) => l());
    }, 5_000);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current time, refreshed every 5 seconds, shared by all subscribers. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeNow,
    () => nowValue,
    () => nowValue,
  );
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      addEventListener("online", cb);
      addEventListener("offline", cb);
      return () => {
        removeEventListener("online", cb);
        removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
