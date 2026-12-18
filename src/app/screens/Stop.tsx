import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useData } from "../data";
import { useT } from "../i18n";
import { Share } from "@capacitor/share";
import { isNative, PUBLIC_URL } from "../platform";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { isGarageRoute, isUnknownRoute } from "../lib/format";
import { Icon } from "../icons";
import { Button, IconButton, LineBadge, ListItem, PanelHeader, SectionTitle, toast } from "../ui";
import { ArrivalRow, StopTitle, groupByRoute, useArrivals } from "./common";

export function shareLink(title: string, path: string, copied: string) {
  const url = new URL(path, PUBLIC_URL).toString();
  if (isNative) {
    Share.share({ title, url, dialogTitle: title }).catch(() => undefined);
  } else if (navigator.share) {
    navigator.share({ title, url }).catch(() => undefined);
  } else {
    navigator.clipboard?.writeText(url).then(() => toast(copied), () => undefined);
  }
}

export function StopScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/");
  const { id = "" } = useParams();
  const { index, snapshot } = useData();
  const stop = index?.stopsById.get(id);
  const arrivals = useArrivals(id);
  const favorite = useStore((s) => s.favorites.includes(id));
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const pushRecent = useStore((s) => s.pushRecent);
  const showIdleLines = useStore((s) => s.showIdleLines);

  useEffect(() => {
    if (stop) pushRecent(id);
  }, [id, stop, pushRecent]);

  if (index && !stop) {
    return (
      <div>
        <PanelHeader title={t("stopNotFound")} onBack={back} backLabel={t("back")} />
      </div>
    );
  }

  const inService = new Set<string>();
  for (const v of snapshot?.vehicles ?? []) {
    const short = index?.routesById.get(v.r)?.short;
    if (isGarageRoute(v.r, short) || isUnknownRoute(v.r, short)) continue;
    inService.add(v.r);
  }
  const routes = [...(index?.stopRoutes.get(id) ?? [])]
    .map((rid) => index!.routesById.get(rid)!)
    .filter((r) => r && (showIdleLines || inService.has(r.id)))
    .sort((a, b) => {
      const idle = Number(!inService.has(a.id)) - Number(!inService.has(b.id));
      return idle || a.short.localeCompare(b.short, "en", { numeric: true });
    });
  const groups = groupByRoute(arrivals);
  const dest = index?.stopDest.get(id);
  const stationId = index?.stationOfStop.get(id);
  const siblings = (stationId ? index?.stationsById.get(stationId)?.stops ?? [] : []).filter((sid) => sid !== id);

  return (
    <div>
      <PanelHeader
        title={stop?.name ?? "..."}
        subtitle={dest ? t("toDest", { x: dest }) : undefined}
        onBack={back}
        backLabel={t("back")}
        actions={
          <>
            <IconButton
              icon={favorite ? "star" : "starOutline"}
              label={t("favorites")}
              active={favorite}
              onClick={() => toggleFavorite(id)}
            />
            <IconButton
              icon="share"
              label={t("share")}
              onClick={() => shareLink(stop?.name ?? "Ecart", paths.stop(id), t("copied"))}
            />
          </>
        }
      />
      {stop && (
        <div className="px-4 pb-2">
          <Button
            icon="nearMe"
            className="w-full"
            onClick={() => {
              useStore.getState().setDestination({ name: stop.name, lat: stop.lat, lon: stop.lon, stopId: id });
              navigate("/search");
            }}
          >
            {t("directions")}
          </Button>
        </div>
      )}
      <SectionTitle>{t("departures")}</SectionTitle>
      {groups.length === 0 && <p className="px-4 py-6 text-on-surface-variant">{t("noArrivals")}</p>}
      <div className="flex flex-col gap-3 px-3">
        {groups.map(([rid, list]) => {
          const route = index?.routesById.get(rid);
          return (
            <section
              key={rid}
              aria-label={`${t("line")} ${route?.short ?? rid}`}
              className="overflow-hidden rounded-2xl bg-surface-container"
            >
              {list.slice(0, 3).map((a) => (
                <ArrivalRow key={a.vehicleId} a={a} onClick={() => navigate(paths.vehicle(a.vehicleId))} />
              ))}
            </section>
          );
        })}
      </div>
      {routes.length > 0 && (
        <>
          <SectionTitle>{t("lines")}</SectionTitle>
          <div className="flex flex-wrap gap-2 px-4 pb-2">
            {routes.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-label={`${t("openLine")} ${r.short}`}
                onClick={() => navigate(paths.line(r.id))}
                className="state shrink-0 rounded-lg p-1"
              >
                <LineBadge route={r} size="lg" dim={!inService.has(r.id)} />
              </button>
            ))}
          </div>
        </>
      )}
      {siblings.length > 0 && (
        <>
          <SectionTitle>{t("otherDirections")}</SectionTitle>
          {siblings.map((sid) => {
            const s = index?.stopsById.get(sid);
            if (!s) return null;
            return (
              <ListItem
                key={sid}
                leading={<Icon name="stop" className="text-primary" />}
                title={<StopTitle id={sid} name={s.name} />}
                onClick={() => navigate(paths.stop(sid))}
              />
            );
          })}
        </>
      )}
    </div>
  );
}
