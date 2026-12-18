import { useNavigate, useParams } from "react-router-dom";
import { useData, useMediaQuery, useNow } from "../data";
import { useT } from "../i18n";
import { fmtAge } from "../lib/format";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { photoLicenseName } from "../photos";
import { photoFor } from "../vehicle-files";
import { Button, IconButton, ListItem, LineBadge, PanelHeader, SectionTitle, cx } from "../ui";
import { Icon } from "../icons";
import { EtaText } from "./common";
import { TripCard } from "./Trip";

function Stat({ label, value, unit, dim }: { label: string; value: string; unit?: string; dim?: boolean }) {
  return (
    <div className="flex-1 rounded-2xl bg-surface-container px-4 py-3">
      <p className="text-xs text-on-surface-variant">{label}</p>
      <p className={cx("text-2xl font-medium tabular-nums", dim && "text-on-surface-variant")}>
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-on-surface-variant">{unit}</span>}
      </p>
    </div>
  );
}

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
      <div className="flex flex-col gap-2 px-4 pb-3">
        <Button
          variant="filled"
          size="lg"
          icon={tracking ? "close" : "nearMe"}
          className="w-full"
          onClick={() => (tracking ? endTrip() : beginTrip({ vehicleId: v.id, patternKey: pattern?.key ?? null }))}
        >
          {tracking ? t("stopTrip") : t("track")}
        </Button>
        <Button variant="tonal" icon="locate" onClick={() => (following ? setFollow(null) : setFollow(v.id))}>
          {following ? t("unfollow") : t("follow")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pb-1 text-sm text-on-surface-variant">
        {v.w === 1 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-3 py-1">
            <Icon name="accessible" size={16} />
            {t("wheelchair")}
          </span>
        )}
        {v.b === 1 && <span className="rounded-full bg-surface-container-high px-3 py-1">{t("bikes")}</span>}
      </div>
      <details className="px-4 py-2">
        <summary className="cursor-pointer text-sm font-medium text-primary">{t("details")}</summary>
        <div className="flex gap-3 pt-3">
          <Stat label={t("speed")} value={v.spd == null ? "-" : String(Math.round(v.spd))} unit={v.spd == null ? undefined : t("km")} />
          <Stat label={t("lastUpdate")} value={fmtAge(age)} dim={age > 120} />
        </div>
      </details>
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
      <VehiclePhoto label={v.label} />
    </div>
  );
}

function VehiclePhoto({ label }: { label: string }) {
  const t = useT();
  const photo = photoFor(label);
  if (!photo) return null;
  const licenseName = photoLicenseName(photo.license);
  const credit = licenseName
    ? t("photoByLicense", { author: photo.author, license: licenseName })
    : t("photoBy", { author: photo.author });
  return (
    <div className="px-4 pt-4">
      {photo.image && <img src={photo.image} alt={credit} className="mb-2 max-h-80 w-full rounded-2xl bg-surface-container object-contain" />}
      <a href={photo.source} target="_blank" rel="noreferrer" className="text-sm text-primary">
        {credit}
      </a>
    </div>
  );
}
