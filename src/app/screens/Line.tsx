import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { haversine } from "../../shared/geo";
import { walkMinutes } from "../../shared/direct";
import { etaSeconds } from "../../shared/trip";
import type { LiveVehicle, PatternInfo, StopInfo } from "../../shared/types";
import { useData, useNow } from "../data";
import { Icon } from "../icons";
import { useT, type T } from "../i18n";
import { fmtEta, hexToCss, routeKind, type RouteKind } from "../lib/format";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { IconButton, LineBadge, PanelHeader, Segmented, cx, kindIcon } from "../ui";
import { EtaText } from "./common";

/** One pattern per direction: the one that serves the most stops. */
function directions(patterns: PatternInfo[]): PatternInfo[] {
  const best = new Map<number, PatternInfo>();
  for (const p of patterns) {
    const cur = best.get(p.dir);
    if (!cur || p.stops.length > cur.stops.length) best.set(p.dir, p);
  }
  return [...best.values()].sort((a, b) => a.dir - b.dir);
}

function fleetTitle(t: T, kind: RouteKind, n: number): string {
  if (n === 0) return t(kind === "tram" ? "noTrams" : kind === "trolleybus" ? "noTrolleybuses" : "noBuses");
  if (n === 1) return t(kind === "tram" ? "oneTram" : kind === "trolleybus" ? "oneTrolleybus" : "oneBus");
  return t(kind === "tram" ? "nTrams" : kind === "trolleybus" ? "nTrolleybuses" : "nBuses", { n });
}

function nearestOnPattern(
  pattern: PatternInfo,
  stopsById: Map<string, StopInfo>,
  me: { lat: number; lon: number },
): { index: number; meters: number } | null {
  let best: { index: number; meters: number } | null = null;
  for (let i = 0; i < pattern.stops.length; i++) {
    const stop = stopsById.get(pattern.stops[i]);
    if (!stop) continue;
    const meters = haversine(me.lat, me.lon, stop.lat, stop.lon);
    if (!best || meters < best.meters) best = { index: i, meters };
  }
  return best;
}

function nearestOnRoute(
  dirs: PatternInfo[],
  stopsById: Map<string, StopInfo>,
  me: { lat: number; lon: number },
): { dirIdx: number; index: number; meters: number } | null {
  let best: { dirIdx: number; index: number; meters: number } | null = null;
  for (let d = 0; d < dirs.length; d++) {
    const hit = nearestOnPattern(dirs[d], stopsById, me);
    if (hit && (!best || hit.meters < best.meters)) best = { dirIdx: d, ...hit };
  }
  return best;
}

function vehiclePassed(v: LiveVehicle, stopIdx: number, stopDist: number): boolean {
  return v.ni > stopIdx || v.d > stopDist;
}

function Spine({ color, first, last }: { color: string; first: boolean; last: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="absolute left-1/2 w-1 -translate-x-1/2"
      style={{
        background: color,
        opacity: 0.4,
        top: first ? "50%" : 0,
        bottom: last ? "50%" : 0,
        borderRadius: first && last ? 999 : first ? "999px 999px 0 0" : last ? "0 0 999px 999px" : 0,
      }}
    />
  );
}

export function LineScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/lines");
  const { id = "" } = useParams();
  const { index, snapshot } = useData();
  const now = useNow();
  const me = useStore((s) => s.me);
  const selected = useStore((s) => s.selected.includes(id));
  const toggle = useStore((s) => s.toggleRoute);
  const [dirIdx, setDirIdx] = useState(0);
  const dirLocked = useRef(false);
  const closestRef = useRef<HTMLButtonElement>(null);

  const route = index?.routesById.get(id);
  const dirs = useMemo(() => directions(index?.patternsByRoute.get(id) ?? []), [index, id]);
  const pattern = dirs[Math.min(dirIdx, dirs.length - 1)];

  useEffect(() => {
    dirLocked.current = false;
    setDirIdx(0);
  }, [id]);

  useEffect(() => {
    if (dirLocked.current || !me || !index || dirs.length === 0) return;
    const hit = nearestOnRoute(dirs, index.stopsById, me);
    if (hit) setDirIdx(hit.dirIdx);
  }, [me, index, dirs]);

  const closest = useMemo(() => {
    if (!pattern || !index || !me) return null;
    return nearestOnPattern(pattern, index.stopsById, me);
  }, [pattern, index, me]);

  useEffect(() => {
    closestRef.current?.scrollIntoView({ block: "nearest" });
  }, [closest?.index, pattern?.id]);

  // Vehicles of the shown pattern, bucketed by the gap (before stop index n) they are in.
  const gaps = useMemo(() => {
    const m = new Map<number, LiveVehicle[]>();
    if (!pattern) return m;
    for (const v of snapshot?.vehicles ?? []) {
      if (v.p !== pattern.id) continue;
      const list = m.get(v.ni);
      if (list) list.push(v);
      else m.set(v.ni, [v]);
    }
    return m;
  }, [pattern, snapshot]);

  if (index && !route) {
    return <PanelHeader title={t("lineNotFound")} onBack={back} backLabel={t("back")} />;
  }
  if (!route || !index) return <PanelHeader title="..." onBack={back} backLabel={t("back")} />;

  const color = hexToCss(route.color);
  const kind = routeKind(route);
  const total = (snapshot?.vehicles ?? []).filter((v) => v.r === id).length;
  const onDir = pattern ? (snapshot?.vehicles ?? []).filter((v) => v.p === pattern.id) : [];

  let subtitle = total ? undefined : t("noneInService");
  if (pattern && onDir.length > 0) {
    if (closest) {
      const waits = onDir
        .filter((v) => !vehiclePassed(v, closest.index, pattern.stopDist[closest.index] ?? 0))
        .map((v) => etaSeconds(v.e, v.ni, closest.index, Math.max(0, (now - v.ts) / 1000)))
        .filter((s): s is number => s != null);
      if (waits.length > 0) {
        const avg = waits.reduce((a, b) => a + b, 0) / waits.length;
        subtitle = t("avgWait", { t: fmtEta(avg, t("now")) });
      }
    } else {
      const soonest = Math.min(...onDir.map((v) => Math.max(0, (v.e[0] ?? 0) - (now - v.ts) / 1000)));
      if (Number.isFinite(soonest)) subtitle = t("nextIn", { t: fmtEta(soonest, t("now")) });
    }
  }

  const rows: { key: string; vehicle?: LiveVehicle; stopIdx: number; sid?: string }[] = [];
  if (pattern) {
    for (let i = 0; i < pattern.stops.length; i++) {
      for (const v of gaps.get(i) ?? []) rows.push({ key: `v-${v.id}`, vehicle: v, stopIdx: i });
      rows.push({ key: `s-${pattern.stops[i]}-${i}`, stopIdx: i, sid: pattern.stops[i] });
    }
  }

  return (
    <div>
      <PanelHeader
        title={fleetTitle(t, kind, total)}
        subtitle={subtitle}
        onBack={back}
        backLabel={t("back")}
        leading={<LineBadge route={route} size="lg" />}
        actions={
          <IconButton
            icon={selected ? "eye" : "eyeOff"}
            active={selected}
            label={selected ? t("hideFromMap") : t("showOnMap")}
            onClick={() => toggle(id)}
          />
        }
      />
      {dirs.length > 1 && (
        <div className="px-4 pb-3">
          <Segmented
            label={t("direction")}
            value={Math.min(dirIdx, dirs.length - 1)}
            onChange={(v) => {
              dirLocked.current = true;
              setDirIdx(v);
            }}
            options={dirs.map((d, i) => ({ value: i, label: d.headsign ? `${t("towards", { x: d.headsign })}` : `${t("direction")} ${i + 1}` }))}
          />
        </div>
      )}
      {pattern && (
        <ol aria-label={t("stops")} className="pb-2">
          {rows.map((row, ri) => {
            const first = ri === 0;
            const last = ri === rows.length - 1;
            if (row.vehicle) {
              const v = row.vehicle;
              const i = row.stopIdx;
              const prevD = i > 0 ? pattern.stopDist[i - 1] : 0;
              const nextD = pattern.stopDist[i];
              const frac = nextD > prevD ? Math.min(1, Math.max(0, (v.d - prevD) / (nextD - prevD))) : 0;
              const age = Math.max(0, (now - v.ts) / 1000);
              const passed = closest != null && vehiclePassed(v, closest.index, pattern.stopDist[closest.index] ?? 0);
              const nextStop = index.stopsById.get(pattern.stops[v.ni] ?? "");
              let secs: number | undefined;
              if (closest && !passed) secs = etaSeconds(v.e, v.ni, closest.index, age);
              else if (!closest) secs = Math.max(0, (v.e[0] ?? 0) - age);
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    onClick={() => navigate(paths.vehicle(v.id))}
                    className={cx("state relative flex min-h-12 w-full items-center gap-3 pl-4 pr-4 text-left", passed && "opacity-50")}
                    aria-label={`${t("vehicle")} ${v.label}`}
                  >
                    <span className="relative flex w-10 justify-center self-stretch">
                      <Spine color={color} first={first} last={last} />
                      <span
                        className="relative z-10 my-auto grid size-8 place-items-center rounded-full shadow-elev1"
                        style={{ background: color, color: "#fff" }}
                        title={`${Math.round(frac * 100)}%`}
                      >
                        <Icon name={kindIcon(route.type)} size={18} />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-on-surface-variant">
                      <span className="block truncate text-on-surface">{v.label}</span>
                      <span className="block truncate">
                        {passed
                          ? t("passed")
                          : closest
                            ? t("toStop", { x: index.stopsById.get(pattern.stops[closest.index])?.name ?? "" })
                            : nextStop
                              ? t("toStop", { x: nextStop.name })
                              : null}
                        {v.spd != null && !passed && <> · {Math.round(v.spd)} {t("km")}</>}
                      </span>
                    </span>
                    {passed ? (
                      <span className="text-sm font-medium text-on-surface-variant">{t("passed")}</span>
                    ) : secs != null ? (
                      <EtaText seconds={secs} className="text-sm font-medium text-on-surface" />
                    ) : null}
                  </button>
                </li>
              );
            }
            const sid = row.sid!;
            const i = row.stopIdx;
            const stop = index.stopsById.get(sid);
            const isClosest = closest?.index === i;
            const behind = closest != null && i < closest.index;
            return (
              <li key={row.key}>
                <button
                  ref={isClosest ? closestRef : undefined}
                  type="button"
                  onClick={() => navigate(paths.stop(sid))}
                  className="state flex min-h-12 w-full items-center gap-3 pl-4 pr-4 text-left"
                >
                  <span className="relative flex w-10 justify-center self-stretch">
                    <Spine color={color} first={first} last={last} />
                    <span
                      className={cx(
                        "relative z-10 my-auto rounded-full border-[3px] bg-surface-container-low",
                        isClosest ? "size-4" : "size-3.5",
                      )}
                      style={{ borderColor: color, background: isClosest ? color : undefined }}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx("block truncate text-base", behind ? "text-on-surface-variant" : "text-on-surface", isClosest && "font-medium")}>
                      {stop?.name ?? sid}
                    </span>
                    {isClosest && (
                      <span className="block truncate text-sm text-primary">
                        {t("closestToYou")}
                        {closest && <> · {t("walkMin", { n: walkMinutes(closest.meters) })}</>}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
