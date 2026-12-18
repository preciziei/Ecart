import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { arrivalsForStop } from "../../shared/arrivals";
import { haversine } from "../../shared/geo";
import { useData, useMediaQuery, useNow } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { fmtDist, norm } from "../lib/format";
import { flyTo } from "../MapView";
import { paths } from "../routes";
import { requestLocation, useStore } from "../store";
import { Button, ListItem, PanelHeader } from "../ui";
import { NextChips, StopTitle } from "./common";

const MAX_ROWS = 40;

/** Stops of one station, shown under its row. */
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
            title={<StopTitle id={id} name={s.name} />}
            subtitle={<NextChips arrivals={arrivals} />}
            onClick={() => navigate(paths.stop(id))}
          />
        );
      })}
    </div>
  );
}

export function StationsScreen() {
  const t = useT();
  const desktop = useMediaQuery("(min-width: 840px)");
  const navigate = useNavigate();
  const { index } = useData();
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const locError = useStore((s) => s.locError);
  const openStation = useStore((s) => s.openStation);
  const setOpenStation = useStore((s) => s.setOpenStation);
  const setMenuHidden = useStore((s) => s.setMenuHidden);
  const [query, setQuery] = useState("");

  // If permission was already granted, start right away.
  useEffect(() => {
    if (me || !("permissions" in navigator)) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((p) => {
        if (p.state === "granted") requestLocation();
      })
      .catch(() => undefined);
  }, [me]);

  const rows = useMemo(() => {
    if (!index) return [];
    const q = norm(query);
    const list = index.stations
      .filter((s) => !q || norm(s.name).includes(q))
      .map((s) => ({ s, d: me ? haversine(me.lat, me.lon, s.lat, s.lon) : null }));
    if (me) list.sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
    else list.sort((a, b) => a.s.name.localeCompare(b.s.name));
    return list.slice(0, MAX_ROWS);
  }, [index, query, me]);

  const choose = (id: string) => {
    const st = index?.stationsById.get(id);
    if (!st) return;
    if (st.stops.length === 1) return navigate(paths.stop(st.stops[0]));
    if (openStation === id) return setOpenStation(null);
    // Ungroup it on the map. On phones the sheet steps aside; the bus circle in the nav bar brings it back.
    setOpenStation(id);
    flyTo(st.lat, st.lon, 16.5);
    if (!desktop) setMenuHidden(true);
  };

  return (
    <div className="pb-4">
      <PanelHeader title={t("stations")} subtitle={t("stationsHint")} />
      <div className="px-4 pb-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("filterStations")}
          placeholder={t("filterStations")}
          className="h-12 w-full rounded-full bg-surface-container-high px-5 outline-none focus:ring-2 focus:ring-primary"
        />
      </div>
      {!me && (
        <div className="flex flex-col items-start gap-3 px-4 py-2">
          <Button icon="locate" onClick={() => requestLocation((m) => flyTo(m.lat, m.lon, 15.5))} disabled={locating}>
            {locating ? t("locating") : t("enableLocation")}
          </Button>
          {!locating && locError && <p className="text-sm text-error">{t("locationDenied")}</p>}
        </div>
      )}
      {rows.length === 0 && <p className="px-4 py-6 text-on-surface-variant">{t("noResults")}</p>}
      {rows.map(({ s, d }) => {
        const multi = s.stops.length > 1;
        const open = openStation === s.id;
        return (
          <div key={s.id}>
            <ListItem
              leading={
                multi ? (
                  <span className="grid size-8 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary">
                    {s.stops.length}
                  </span>
                ) : (
                  <Icon name="stop" className="text-primary" />
                )
              }
              title={multi ? s.name : <StopTitle id={s.stops[0]} name={s.name} />}
              subtitle={multi ? t("stationStops", { n: s.stops.length }) : undefined}
              trailing={
                <span className="flex items-center gap-1">
                  {d !== null && fmtDist(d)}
                  {multi && <Icon name="expand" size={20} className={open ? "rotate-180" : undefined} />}
                </span>
              }
              selected={open}
              onClick={() => choose(s.id)}
            />
            {open && <StationStops ids={s.stops} />}
          </div>
        );
      })}
    </div>
  );
}
