import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { directOptions, walkMinutes, type DirectOption } from "../../shared/direct";
import type { GeocodeResult } from "../../shared/geocode";
import { useData, useNow } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { fmtEta, norm } from "../lib/format";
import { haptic } from "../native/haptics";
import { API_BASE } from "../platform";
import { flyTo } from "../MapView";
import { paths, useBack } from "../routes";
import { requestLocation, useStore, type PlacePoint } from "../store";
import { Button, IconButton, LineBadge, ListItem, SectionTitle, kindIcon, toast } from "../ui";
import { StopTitle } from "./common";

const MAX_STOPS = 30;

async function fetchPlaces(q: string, lat?: number, lon?: number, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({ q });
  if (lat != null && lon != null) {
    params.set("lat", String(lat));
    params.set("lon", String(lon));
  }
  const res = await fetch(`${API_BASE}/api/geocode?${params}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as { results?: GeocodeResult[] };
  return body.results ?? [];
}

function OptionRow({ opt, onStart }: { opt: DirectOption; onStart: (opt: DirectOption) => void }) {
  const t = useT();
  const { index } = useData();
  const route = index?.routesById.get(opt.routeId);
  const board = index?.stopsById.get(opt.boardStopId)?.name ?? opt.boardStopId;
  const alight = index?.stopsById.get(opt.alightStopId)?.name ?? opt.alightStopId;
  const wait = opt.waitS != null ? fmtEta(opt.waitS, t("now")) : null;
  return (
    <ListItem
      leading={route ? <LineBadge route={route} /> : <Icon name="bus" />}
      title={route?.long || opt.headsign || route?.short || opt.routeId}
      subtitle={
        <span className="flex flex-col">
          <span className="inline-flex items-center gap-1">
            <Icon name={route ? kindIcon(route.type) : "bus"} size={14} />
            {t("rideStops", { n: opt.rideStops })}
            {wait ? ` · ${wait}` : ""}
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="walk" size={14} />
            {t("walkMin", { n: walkMinutes(opt.boardWalkM + opt.alightWalkM) })}
            {" · "}
            {board} → {alight}
          </span>
        </span>
      }
      trailing={opt.vehicleId ? undefined : <span className="text-xs text-on-surface-variant">{t("notRunning")}</span>}
      onClick={opt.vehicleId ? () => onStart(opt) : undefined}
    />
  );
}

function DestinationCard({ dest }: { dest: PlacePoint }) {
  const t = useT();
  const navigate = useNavigate();
  const { index, bundle, snapshot } = useData();
  const now = useNow();
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const originStopId = useStore((s) => s.originStopId);
  const setOriginStopId = useStore((s) => s.setOriginStopId);
  const setPlace = useStore((s) => s.setPlace);
  const beginTrip = useStore((s) => s.beginTrip);
  const [pickingOrigin, setPickingOrigin] = useState(false);

  useEffect(() => {
    flyTo(dest.lat, dest.lon, 15);
  }, [dest.lat, dest.lon]);

  const origin = originStopId ? index?.stopsById.get(originStopId) : undefined;
  const from = origin ? { lat: origin.lat, lon: origin.lon } : me;
  const result = useMemo(() => {
    if (!from || !bundle) return null;
    return directOptions({
      from,
      to: { lat: dest.lat, lon: dest.lon },
      originStopId: origin?.id,
      stops: bundle.stops,
      patterns: bundle.patterns,
      vehicles: snapshot?.vehicles ?? [],
      now,
    });
  }, [from, dest.lat, dest.lon, origin?.id, bundle, snapshot, now]);

  const start = (opt: DirectOption) => {
    if (!opt.vehicleId) return;
    beginTrip({
      vehicleId: opt.vehicleId,
      patternKey: opt.patternKey,
      from: opt.boardStopId,
      to: opt.alightStopId,
    });
    navigate("/");
  };

  return (
    <div>
      <div className="mx-4 mb-2 rounded-3xl bg-surface-container p-4">
        <p className="flex items-center gap-2 text-xs font-medium text-primary">
          <Icon name="flag" size={16} />
          {t("destination")}
        </p>
        <h2 className="truncate text-xl font-medium text-on-surface">{dest.name}</h2>
        <p className="mt-2 flex items-center gap-2 text-sm text-on-surface-variant">
          <Icon name="nearMe" size={16} />
          <span className="min-w-0 flex-1 truncate">
            {t("originLabel")}: {origin ? origin.name : me ? t("myLocation") : t("enableLocation")}
          </span>
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!me && !origin && (
            <Button icon="locate" onClick={() => requestLocation()} disabled={locating}>
              {locating ? t("locating") : t("enableLocation")}
            </Button>
          )}
          <Button variant="tonal" icon="stop" onClick={() => setPickingOrigin((v) => !v)}>
            {t("changeOrigin")}
          </Button>
          <Button variant="text" icon="home" onClick={() => setPlace({ slot: "home", name: dest.name, lat: dest.lat, lon: dest.lon })}>
            {t("setHome")}
          </Button>
          <Button variant="text" icon="work" onClick={() => setPlace({ slot: "work", name: dest.name, lat: dest.lat, lon: dest.lon })}>
            {t("setWork")}
          </Button>
          {origin && (
            <Button variant="text" onClick={() => setOriginStopId(null)}>
              {t("myLocation")}
            </Button>
          )}
        </div>
      </div>
      {pickingOrigin && index && (
        <OriginList
          onPick={(id) => {
            setOriginStopId(id);
            setPickingOrigin(false);
          }}
        />
      )}
      {result && result.originStops === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("noStopNearStart")}</p>}
      {result && result.originStops > 0 && result.destStops === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("noStopNearDest")}</p>}
      {result && result.originStops > 0 && result.destStops > 0 && result.options.length === 0 && (
        <p className="px-4 py-3 text-on-surface-variant">{t("noDirect")}</p>
      )}
      {result && result.options.length > 0 && (
        <>
          <SectionTitle>{t("directCount", { n: result.options.length })}</SectionTitle>
          {result.options.map((opt) => (
            <OptionRow key={`${opt.patternKey}:${opt.boardStopId}:${opt.alightStopId}`} opt={opt} onStart={start} />
          ))}
        </>
      )}
    </div>
  );
}

function OriginList({ onPick }: { onPick: (id: string) => void }) {
  const t = useT();
  const { index } = useData();
  const [q, setQ] = useState("");
  const nq = norm(q);
  const stops = useMemo(() => {
    if (!index || nq.length < 2) return [];
    return [...index.stopsById.values()].filter((s) => norm(s.name).includes(nq)).slice(0, 12);
  }, [index, nq]);
  return (
    <div className="pb-2">
      <div className="px-4 pb-2">
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("searchStops")}
          aria-label={t("searchStops")}
          className="h-12 w-full rounded-full bg-surface-container-high px-5 outline-none focus:ring-2 focus:ring-primary"
        />
      </div>
      {stops.map((s) => (
        <ListItem key={s.id} leading={<Icon name="stop" className="text-primary" />} title={s.name} onClick={() => onPick(s.id)} />
      ))}
    </div>
  );
}

export function SearchScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/");
  const { index } = useData();
  const recents = useStore((s) => s.recentStops);
  const favorites = useStore((s) => s.favorites);
  const places = useStore((s) => s.places);
  const removeRecent = useStore((s) => s.removeRecent);
  const restoreRecents = useStore((s) => s.restoreRecents);
  const destination = useStore((s) => s.destination);
  const setDestination = useStore((s) => s.setDestination);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<GeocodeResult[]>([]);
  const [placesState, setPlacesState] = useState<"idle" | "loading" | "error">("idle");
  const nq = norm(q);

  useEffect(() => {
    if (nq.length < 2) {
      setFound([]);
      setPlacesState("idle");
      return;
    }
    const ac = new AbortController();
    setPlacesState("loading");
    const timer = window.setTimeout(() => {
      const me = useStore.getState().me;
      fetchPlaces(q.trim(), me?.lat, me?.lon, ac.signal)
        .then((rows) => {
          setFound(rows);
          setPlacesState("idle");
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setFound([]);
          setPlacesState("error");
        });
    }, 280);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [q, nq]);

  const results = useMemo(() => {
    if (!index || !nq) return null;
    const routes = index.routes.filter((r) => norm(r.short).startsWith(nq) || norm(r.long).includes(nq)).slice(0, 12);
    const starts: typeof stops = [];
    const contains: typeof stops = [];
    const stops = [...index.stopsById.values()];
    for (const s of stops) {
      const n = norm(s.name);
      if (n.startsWith(nq)) starts.push(s);
      else if (n.includes(nq)) contains.push(s);
    }
    return { routes, stops: [...starts, ...contains].slice(0, MAX_STOPS) };
  }, [index, nq]);

  const suggested = useMemo(
    () => [...new Set([...favorites, ...recents])].map((id) => index?.stopsById.get(id)).filter((s) => !!s),
    [favorites, recents, index],
  );

  const goBack = () => {
    if (destination) {
      setDestination(null);
      return;
    }
    back();
  };

  const showCard = !!destination && !nq;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-1 px-2">
        <IconButton icon="back" label={t("back")} onClick={goBack} />
        <input
          autoFocus
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("search")}
          className="h-12 min-w-0 flex-1 rounded-full bg-surface-container-high px-5 text-base outline-none focus:ring-2 focus:ring-primary"
        />
        {q && <IconButton icon="close" label={t("clear")} onClick={() => setQ("")} />}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {showCard && destination && <DestinationCard dest={destination} />}
        {!showCard && results && results.routes.length === 0 && results.stops.length === 0 && found.length === 0 && placesState !== "loading" && (
          <p className="px-4 py-6 text-on-surface-variant">{t("noResults")}</p>
        )}
        {!showCard && results && results.routes.length > 0 && (
          <>
            <SectionTitle>{t("lines")}</SectionTitle>
            {results.routes.map((r) => (
              <ListItem
                key={r.id}
                leading={<LineBadge route={r} size="lg" />}
                title={r.long || r.short}
                onClick={() => navigate(paths.line(r.id))}
              />
            ))}
          </>
        )}
        {!showCard && results && results.stops.length > 0 && (
          <>
            <SectionTitle>{t("stops")}</SectionTitle>
            {results.stops.map((s) => (
              <ListItem
                key={s.id}
                leading={<Icon name="stop" className="text-on-surface-variant" />}
                title={<StopTitle id={s.id} name={s.name} />}
                subtitle={[...(index?.stopRoutes.get(s.id) ?? [])]
                  .map((rid) => index?.routesById.get(rid)?.short)
                  .filter(Boolean)
                  .join(", ")}
                onClick={() => navigate(paths.stop(s.id))}
              />
            ))}
          </>
        )}
        {!showCard && nq.length >= 2 && (
          <>
            <SectionTitle>{t("places")}</SectionTitle>
            {placesState === "loading" && <p className="px-4 py-2 text-sm text-on-surface-variant">{t("searchingPlaces")}</p>}
            {placesState === "error" && <p className="px-4 py-2 text-sm text-error">{t("placesUnavailable")}</p>}
            {found.map((p) => (
              <ListItem
                key={`${p.lat},${p.lon},${p.label}`}
                leading={<Icon name="flag" className="text-tertiary" />}
                title={p.name}
                subtitle={p.label}
                onClick={() => {
                  setDestination({ name: p.name, lat: p.lat, lon: p.lon });
                  setQ("");
                }}
              />
            ))}
          </>
        )}
        {!showCard && !results && (
          <>
            {places.length > 0 && (
              <>
                <SectionTitle>{t("places")}</SectionTitle>
                {places.map((p) => (
                  <ListItem
                    key={p.slot}
                    leading={<Icon name={p.slot === "home" ? "home" : "work"} className="text-primary" />}
                    title={t(p.slot)}
                    subtitle={p.name}
                    onClick={() => setDestination({ name: p.name, lat: p.lat, lon: p.lon })}
                  />
                ))}
              </>
            )}
            {suggested.length > 0 && (
              <>
                <SectionTitle>{t("recents")}</SectionTitle>
                {suggested.map((s) => (
                  <ListItem
                    key={s!.id}
                    leading={<Icon name={favorites.includes(s!.id) ? "star" : "history"} className="text-on-surface-variant" />}
                    title={<StopTitle id={s!.id} name={s!.name} />}
                    onClick={() => navigate(paths.stop(s!.id))}
                    trailingAction={
                      favorites.includes(s!.id) ? undefined : (
                        <IconButton
                          icon="close"
                          label={t("removeRecent")}
                          size={20}
                          onClick={() => {
                            const prev = recents;
                            haptic("light");
                            removeRecent(s!.id);
                            toast(t("removed"), { label: t("undo"), onClick: () => restoreRecents(prev) });
                          }}
                        />
                      )
                    }
                  />
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
