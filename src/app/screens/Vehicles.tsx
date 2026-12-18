import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { bearing, haversine } from "../../shared/geo";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { fmtDist, isGarageRoute, isUnknownRoute } from "../lib/format";
import { visibleRouteSet } from "../map-data";
import { paths } from "../routes";
import { useStore } from "../store";
import { LineBadge, ListItem } from "../ui";
import { photoFor } from "../vehicle-files";

/** Vehicles currently drawn on the map. */
export function useMapVehicles() {
  const { snapshot, index } = useData();
  const selected = useStore((s) => s.selected);
  const showGarage = useStore((s) => s.showGarage);
  const showUnknown = useStore((s) => s.showUnknown);
  return useMemo(() => {
    if (!snapshot || !index) return [];
    const visible = visibleRouteSet(selected, undefined, undefined);
    return snapshot.vehicles.filter((v) => {
      const short = index.routesById.get(v.r)?.short;
      if (visible && !visible.has(v.r)) return false;
      if (isGarageRoute(v.r, short) && !showGarage) return false;
      if (isUnknownRoute(v.r, short) && !showUnknown) return false;
      return true;
    });
  }, [snapshot, index, selected, showGarage, showUnknown]);
}

/** Vehicles currently on the map, without a screen header. */
export function VehicleList() {
  const t = useT();
  const navigate = useNavigate();
  const { index, bundle } = useData();
  const me = useStore((s) => s.me);
  const vehicles = useMapVehicles();

  const rows = useMemo(() => {
    if (!index || !bundle) return [];
    const list = vehicles.map((v) => {
      const route = index.routesById.get(v.r);
      const pattern = v.p >= 0 ? bundle.patterns[v.p] : undefined;
      const nextId = pattern?.stops[v.ni];
      const dist = me ? haversine(me.lat, me.lon, v.lat, v.lon) : null;
      // Bearing from the user to the vehicle, so the arrow tells where to look.
      const toward = me ? bearing(me.lat, me.lon, v.lat, v.lon) : null;
      return { v, route, headsign: pattern?.headsign, next: nextId ? index.stopsById.get(nextId)?.name : undefined, dist, toward };
    });
    if (me) list.sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0));
    else list.sort((a, b) => (a.route?.short ?? "").localeCompare(b.route?.short ?? "", undefined, { numeric: true }));
    return list.slice(0, 60);
  }, [vehicles, index, bundle, me]);

  return (
    <div>
      {rows.length === 0 && <p className="px-4 py-6 text-on-surface-variant">{t("noVehicles")}</p>}
      {rows.map(({ v, route, headsign, next, dist, toward }) => (
        <ListItem
          key={v.id}
          leading={route ? <LineBadge route={route} /> : undefined}
          title={headsign || v.label}
          subtitle={next}
          trailing={
            <span className="flex items-center gap-2 tabular-nums">
              {photoFor(v.label) && (
                <span role="img" aria-label={t("hasPhoto")} title={t("hasPhoto")}>
                  <Icon name="photo" size={16} className="text-on-surface-variant" />
                </span>
              )}
              {dist !== null && toward !== null && (
                <span className="flex items-center gap-1">
                  <Icon name="arrow" size={16} style={{ transform: `rotate(${Math.round(toward)}deg)` }} />
                  {fmtDist(dist)}
                </span>
              )}
            </span>
          }
          onClick={() => navigate(paths.vehicle(v.id))}
        />
      ))}
    </div>
  );
}
