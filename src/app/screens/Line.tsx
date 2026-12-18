import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { LiveVehicle, PatternInfo } from "../../shared/types";
import { useData, useNow } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { hexToCss } from "../lib/format";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { IconButton, LineBadge, PanelHeader, Segmented, kindIcon } from "../ui";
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

export function LineScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/lines");
  const { id = "" } = useParams();
  const { index, snapshot } = useData();
  const now = useNow();
  const selected = useStore((s) => s.selected.includes(id));
  const toggle = useStore((s) => s.toggleRoute);
  const [dirIdx, setDirIdx] = useState(0);

  const route = index?.routesById.get(id);
  const dirs = useMemo(() => directions(index?.patternsByRoute.get(id) ?? []), [index, id]);
  const pattern = dirs[Math.min(dirIdx, dirs.length - 1)];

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
  const total = (snapshot?.vehicles ?? []).filter((v) => v.r === id).length;

  return (
    <div>
      <PanelHeader
        title={route.long || route.short}
        subtitle={total ? t("inService", { n: total }) : t("noneInService")}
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
            onChange={setDirIdx}
            options={dirs.map((d, i) => ({ value: i, label: d.headsign ? `${t("towards", { x: d.headsign })}` : `${t("direction")} ${i + 1}` }))}
          />
        </div>
      )}
      {pattern && (
        <ol aria-label={t("stops")} className="pb-2">
          {pattern.stops.map((sid, i) => {
            const stop = index.stopsById.get(sid);
            const here = gaps.get(i) ?? [];
            const last = i === pattern.stops.length - 1;
            return (
              <li key={`${sid}-${i}`}>
                {here.map((v) => {
                  const prevD = i > 0 ? pattern.stopDist[i - 1] : 0;
                  const nextD = pattern.stopDist[i];
                  const frac = nextD > prevD ? Math.min(1, Math.max(0, (v.d - prevD) / (nextD - prevD))) : 0;
                  const secs = Math.max(0, (v.e[0] ?? 0) - (now - v.ts) / 1000);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => navigate(paths.vehicle(v.id))}
                      className="state relative flex min-h-12 w-full items-center gap-3 pl-4 pr-4 text-left"
                      aria-label={`${t("vehicle")} ${v.label}`}
                    >
                      <span className="relative flex w-10 justify-center self-stretch">
                        <span className="absolute inset-y-0 w-1 rounded-full" style={{ background: color, opacity: 0.35 }} />
                        <span
                          className="relative z-10 my-auto grid size-8 place-items-center rounded-full shadow-elev1"
                          style={{ background: color, color: "#fff" }}
                          title={`${Math.round(frac * 100)}%`}
                        >
                          <Icon name={kindIcon(route.type)} size={18} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1 text-sm text-on-surface-variant">
                        {v.label}
                        {v.spd != null && <> &middot; {Math.round(v.spd)} {t("km")}</>}
                      </span>
                      <EtaText seconds={secs} className="text-sm font-medium text-on-surface" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => navigate(paths.stop(sid))}
                  className="state flex min-h-12 w-full items-center gap-3 pl-4 pr-4 text-left"
                >
                  <span className="relative flex w-10 justify-center self-stretch">
                    <span
                      className="absolute w-1 rounded-full"
                      style={{ background: color, opacity: 0.35, top: i === 0 ? "50%" : 0, bottom: last ? "50%" : 0 }}
                    />
                    <span
                      className="relative z-10 my-auto size-3.5 rounded-full border-[3px] bg-surface-container-low"
                      style={{ borderColor: color }}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-base text-on-surface">{stop?.name ?? sid}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
