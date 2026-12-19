import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { arrivalsForStop } from "../../shared/arrivals";
import { haversine } from "../../shared/geo";
import { walkMinutes } from "../../shared/direct";
import { useData, useNow } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { fmtDist } from "../lib/format";
import { paths } from "../routes";
import { requestLocation, useStore } from "../store";
import { Button, ListItem, SectionTitle } from "../ui";
import { NextChips, StopTitle } from "./common";
import { SelectedChips } from "./Home";

const NEARBY = 4;

function StationStops({ ids }: { ids: string[] }) {
  const navigate = useNavigate();
  const { index, snapshot, bundle } = useData();
  const now = useNow();
  return (
    <div className="ml-4 border-l-2 border-primary-container">
      {ids.map((id) => {
        const s = index?.stopsById.get(id);
        if (!s) return null;
        const arrivals = snapshot && bundle ? arrivalsForStop(id, snapshot.vehicles, bundle.patterns, now) : [];
        return (
          <ListItem
            key={id}
            leading={<Icon name="stop" className="text-primary" />}
            title={<StopTitle id={id} name={s.name} />}
            subtitle={<NextChips arrivals={arrivals} />}
            onClick={() => navigate(paths.stop(id))}
          />
        );
      })}
    </div>
  );
}

/** Map home: where you're going, what's nearby, and the stops you kept. */
export function ExploreScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { index, snapshot, bundle } = useData();
  const now = useNow();
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const locError = useStore((s) => s.locError);
  const favorites = useStore((s) => s.favorites);
  const openStation = useStore((s) => s.openStation);
  const setOpenStation = useStore((s) => s.setOpenStation);

  useEffect(() => {
    if (me || !("permissions" in navigator)) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((p) => {
        if (p.state === "granted") requestLocation();
      })
      .catch(() => undefined);
  }, [me]);

  const nearby = useMemo(() => {
    if (!index || !me) return [];
    return index.stations
      .map((s) => ({ s, d: haversine(me.lat, me.lon, s.lat, s.lon) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, NEARBY);
  }, [index, me]);

  const choose = (id: string) => {
    const st = index?.stationsById.get(id);
    if (!st) return;
    if (st.stops.length === 1) return navigate(paths.stop(st.stops[0]));
    setOpenStation(openStation === id ? null : id);
  };

  return (
    <div className="pb-4">
      <div className="px-4 pb-2">
        <SelectedChips />
      </div>
      <SectionTitle icon="stop">{t("nearby")}</SectionTitle>
      {!me && (
        <div className="flex flex-col items-start gap-2 px-4 py-2">
          <Button icon="locate" onClick={() => requestLocation()} disabled={locating}>
            {locating ? t("locating") : t("enableLocation")}
          </Button>
          {!locating && locError && <p className="text-sm text-error">{t("locationDenied")}</p>}
        </div>
      )}
      {me && nearby.length === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("nearbyEmpty")}</p>}
      {nearby.map(({ s, d }) => {
        const multi = s.stops.length > 1;
        const open = openStation === s.id;
        const arrivals = !multi && snapshot && bundle ? arrivalsForStop(s.stops[0], snapshot.vehicles, bundle.patterns, now) : [];
        return (
          <div key={s.id}>
            <ListItem
              leading={<Icon name="stop" className="text-primary" />}
              title={
                multi ? (
                  s.name
                ) : (
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 truncate">
                      <StopTitle id={s.stops[0]} name={s.name} />
                    </span>
                    <span className="flex shrink-0 flex-col items-end whitespace-nowrap text-sm font-normal leading-tight text-on-surface-variant">
                      <span className="inline-flex items-center gap-1">
                        <Icon name="walk" size={14} />
                        {t("walkMin", { n: walkMinutes(d) })}
                      </span>
                      <span className="tabular-nums">{fmtDist(d)}</span>
                    </span>
                  </span>
                )
              }
              subtitle={multi ? t("stationStops", { n: s.stops.length }) : <NextChips arrivals={arrivals} />}
              trailing={multi ? <Icon name="expand" size={20} className={open ? "rotate-180" : undefined} /> : undefined}
              selected={open}
              onClick={() => choose(s.id)}
            />
            {open && <StationStops ids={s.stops} />}
          </div>
        );
      })}

      <SectionTitle icon="star">{t("favorites")}</SectionTitle>
      {favorites.length === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("noFavorites")}</p>}
      {favorites.slice(0, 6).map((id) => {
        const stop = index?.stopsById.get(id);
        if (!stop) return null;
        const arrivals = snapshot && bundle ? arrivalsForStop(id, snapshot.vehicles, bundle.patterns, now) : [];
        return (
          <ListItem
            key={id}
            leading={<Icon name="star" className="text-primary" />}
            title={<StopTitle id={id} name={stop.name} />}
            subtitle={<NextChips arrivals={arrivals} />}
            onClick={() => navigate(paths.stop(id))}
          />
        );
      })}
    </div>
  );
}
