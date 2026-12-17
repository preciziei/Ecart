import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { arrivalsForStop } from "../../shared/arrivals";
import { haversine } from "../../shared/geo";
import { useData, useNow } from "../data";
import { useT } from "../i18n";
import { fmtDist } from "../lib/format";
import { flyTo } from "../MapView";
import { paths } from "../routes";
import { requestLocation, useStore } from "../store";
import { Button, ListItem, PanelHeader } from "../ui";
import { NextChips, StopTitle } from "./common";

const RADIUS_M = 600;
const MAX_STOPS = 8;

export function NearbyScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { index, snapshot, bundle } = useData();
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const locError = useStore((s) => s.locError);
  const now = useNow();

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

  const near = useMemo(() => {
    if (!me || !index) return [];
    return [...index.stopsById.values()]
      .map((s) => ({ s, d: haversine(me.lat, me.lon, s.lat, s.lon) }))
      .filter((x) => x.d <= RADIUS_M)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_STOPS);
  }, [me, index]);

  const rows = useMemo(
    () =>
      near.map(({ s, d }) => ({
        s,
        d,
        arrivals: snapshot && bundle ? arrivalsForStop(s.id, snapshot.vehicles, bundle.patterns, now) : [],
      })),
    [near, snapshot, bundle, now],
  );

  return (
    <div>
      <PanelHeader title={t("nearby")} subtitle={t("nearbyIntro")} />
      {!me && (
        <div className="flex flex-col items-start gap-3 px-4 py-4">
          <Button icon="locate" onClick={() => requestLocation((m) => flyTo(m.lat, m.lon, 15.5))} disabled={locating}>
            {locating ? t("locating") : t("enableLocation")}
          </Button>
          {!locating && locError && <p className="text-sm text-error">{t("locationDenied")}</p>}
        </div>
      )}
      {me && rows.length === 0 && <p className="px-4 py-6 text-on-surface-variant">{t("nearbyEmpty")}</p>}
      {rows.map(({ s, d, arrivals }) => (
        <ListItem
          key={s.id}
          title={<StopTitle id={s.id} name={s.name} />}
          subtitle={<NextChips arrivals={arrivals} />}
          trailing={fmtDist(d)}
          onClick={() => navigate(paths.stop(s.id))}
        />
      ))}
    </div>
  );
}
