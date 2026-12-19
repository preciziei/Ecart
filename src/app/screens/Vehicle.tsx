import { useNavigate, useParams } from "react-router-dom";
import { useData, useMediaQuery, useNow } from "../data";
import { useT } from "../i18n";
import { fmtAge, hexToCss, onColor } from "../lib/format";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { photoLicenseName } from "../photos";
import { photoFor } from "../vehicle-files";
import { Button, IconButton, ListItem, LineBadge, PanelHeader, SectionTitle, cx, kindIcon } from "../ui";
import { Icon } from "../icons";
import { EtaText } from "./common";
import { TripCard } from "./Trip";

export function VehicleScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/");
  const { id = "" } = useParams();
  const { snapshot, index, bundle } = useData();
  const now = useNow();
  const follow = useStore((s) => s.follow);
  const setFollow = useStore((s) => s.setFollow);
  const trip = useStore((s) => s.trip);
  const beginTrip = useStore((s) => s.beginTrip);
  const endTrip = useStore((s) => s.endTrip);

  const desktop = useMediaQuery("(min-width: 840px)");
  const v = snapshot?.vehicles.find((x) => x.id === id);
  const tracking = trip?.vehicleId === id;
  if (tracking && desktop && v && index && bundle) {
    return (
      <div>
        <div className="flex items-center px-1">
          <IconButton icon="back" label={t("back")} onClick={back} />
        </div>
        <div className="px-3 pb-3">
          <TripCard />
        </div>
      </div>
    );
  }
  if (!v || !index || !bundle) {
    return (
      <div>
        <PanelHeader title={t("vehicle")} onBack={back} backLabel={t("back")} />
        <p className="px-4 py-6 text-on-surface-variant">{snapshot ? t("vehicleNotFound") : t("loadingData")}</p>
        {tracking && snapshot && (
          <div className="px-4 pb-3">
            <Button variant="filled" size="lg" icon="close" className="w-full" onClick={() => endTrip()}>
              {t("stopTrip")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  const route = index.routesById.get(v.r);
  const pattern = v.p >= 0 ? bundle.patterns[v.p] : undefined;
  const age = Math.max(0, (now - v.ts) / 1000);
  const following = follow === v.id;
  const upcoming = pattern ? pattern.stops.slice(v.ni, v.ni + v.e.length) : [];
  const photo = photoFor(v.label);
  const licenseName = photo ? photoLicenseName(photo.license) : null;
  const credit = photo
    ? licenseName
      ? t("photoByLicense", { author: photo.author, license: licenseName })
      : t("photoBy", { author: photo.author })
    : null;
  const lineCss = route ? hexToCss(route.color) : "#5f6368";
  const onPhoto = !!photo?.image;
  const ink = onPhoto ? "#fff" : onColor(route?.color ?? "5f6368");

  return (
    <div>
      <PanelHeader
        title={pattern?.headsign ? t("towards", { x: pattern.headsign }) : `${t("vehicle")} ${v.label}`}
        subtitle={v.label}
        onBack={back}
        backLabel={t("back")}
        leading={
          route && (
            <button type="button" aria-label={t("openLine")} onClick={() => navigate(paths.line(route.id))} className="state rounded-lg">
              <LineBadge route={route} size="lg" />
            </button>
          )
        }
      />
      <div className="px-4 pb-3">
        <div className="relative aspect-square overflow-hidden rounded-[28px]" style={{ background: lineCss }}>
          {photo?.image && <img src={photo.image} alt={credit ?? v.label} className="absolute inset-0 size-full object-cover" />}
          {!photo?.image && (
            <div className="absolute inset-0 grid place-items-center" style={{ color: ink }}>
              <Icon name={kindIcon(route?.type)} size={72} />
            </div>
          )}
          <div className={cx("absolute inset-0", onPhoto ? "bg-gradient-to-t from-black/75 via-black/25 to-black/35" : "bg-gradient-to-t from-black/35 to-transparent")} />
          <div className="relative flex h-full flex-col justify-end gap-3 p-4" style={{ color: onPhoto ? "#fff" : ink }}>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span>
                {t("speed")}: {v.spd == null ? "–" : `${Math.round(v.spd)} ${t("km")}`}
              </span>
              <span className={cx(age > 120 && "opacity-70")}>
                {t("lastUpdate")}: {fmtAge(age)}
              </span>
              {v.w === 1 && (
                <span className="inline-flex items-center gap-1">
                  <Icon name="accessible" size={16} />
                  {t("wheelchair")}
                </span>
              )}
              {v.b === 1 && <span>{t("bikes")}</span>}
            </div>
            {photo && credit && (
              <a href={photo.source} target="_blank" rel="noreferrer" className="truncate text-xs underline-offset-2 hover:underline" style={{ color: onPhoto ? "#fff" : ink }}>
                {credit}
              </a>
            )}
            <div className="flex items-center gap-2">
              <Button
                variant="filled"
                size="lg"
                icon={tracking ? "close" : "nearMe"}
                className="min-w-0 flex-1"
                onClick={() => (tracking ? endTrip() : beginTrip({ vehicleId: v.id, patternKey: pattern?.key ?? null }))}
              >
                {tracking ? t("stopTrip") : t("navigate")}
              </Button>
              <button
                type="button"
                aria-label={following ? t("unfollow") : t("follow")}
                aria-pressed={following}
                onClick={() => (following ? setFollow(null) : setFollow(v.id))}
                className={cx(
                  "state grid size-14 shrink-0 place-items-center rounded-full",
                  following ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface",
                )}
              >
                <Icon name="locate" size={24} />
              </button>
            </div>
          </div>
        </div>
      </div>
      {!pattern && <p className="px-4 py-3 text-sm text-on-surface-variant">{t("noRouteData")}</p>}
      {pattern && (
        <>
          <SectionTitle>{t("nextStops")}</SectionTitle>
          {upcoming.length === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("noArrivals")}</p>}
          {upcoming.map((sid, i) => {
            const stop = index.stopsById.get(sid);
            const secs = Math.max(0, v.e[i] - age);
            return (
              <ListItem
                key={`${sid}-${i}`}
                leading={<span className="w-8 text-right text-base tabular-nums text-on-surface-variant">{i + 1}.</span>}
                title={stop ? stop.name : sid}
                trailing={<EtaText seconds={secs} className="text-base font-medium text-on-surface" />}
                onClick={() => navigate(paths.stop(sid))}
              />
            );
          })}
          {v.q < 2 && upcoming.length > 0 && <p className="px-4 pt-2 text-xs text-on-surface-variant">{t("estimatedHint")}</p>}
        </>
      )}
    </div>
  );
}
