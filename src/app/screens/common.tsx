import { useMemo } from "react";
import { arrivalsForStop } from "../../shared/arrivals";
import type { ArrivalInfo, RouteInfo } from "../../shared/types";
import { useData, useNow } from "../data";
import { useT } from "../i18n";
import { fmtEta } from "../lib/format";
import { LineBadge, QualityDot, cx } from "../ui";

/** Stop name plus a subtle direction hint ("to X"), when one is known. */
export function StopTitle({ id, name }: { id: string; name: string }) {
  const t = useT();
  const { index } = useData();
  const dest = index?.stopDest.get(id);
  return (
    <>
      {name}
      {dest && <span className="text-sm font-normal text-on-surface-variant"> {t("toDest", { x: dest })}</span>}
    </>
  );
}

/** Live arrivals at a stop, recomputed as time passes. */
export function useArrivals(stopId: string | undefined): ArrivalInfo[] {
  const { snapshot, bundle } = useData();
  const now = useNow();
  return useMemo(
    () => (stopId && snapshot && bundle ? arrivalsForStop(stopId, snapshot.vehicles, bundle.patterns, now) : []),
    [stopId, snapshot, bundle, now],
  );
}

export function useRoute(id: string | undefined): RouteInfo | undefined {
  const { index } = useData();
  return id ? index?.routesById.get(id) : undefined;
}

/** Group arrivals by line, soonest line first. */
export function groupByRoute(arrivals: ArrivalInfo[]): [string, ArrivalInfo[]][] {
  const m = new Map<string, ArrivalInfo[]>();
  for (const a of arrivals) {
    const list = m.get(a.routeId);
    if (list) list.push(a);
    else m.set(a.routeId, [a]);
  }
  return [...m];
}

export function EtaText({ seconds, className }: { seconds: number; className?: string }) {
  const t = useT();
  return <span className={cx("tabular-nums", className)}>{fmtEta(seconds, t("now"))}</span>;
}

/** One arrival: line badge, where it is heading and when it arrives. */
export function ArrivalRow({ a, onClick }: { a: ArrivalInfo; onClick?: () => void }) {
  const t = useT();
  const { index, bundle } = useData();
  const route = index?.routesById.get(a.routeId);
  const pattern = bundle?.patterns[a.patternId];
  const body = (
    <>
      {route && <LineBadge route={route} />}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-base text-on-surface">{pattern?.headsign || a.label}</span>
        <span className="block truncate text-xs text-on-surface-variant">{a.label}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <EtaText seconds={a.seconds} className="text-xl font-medium text-on-surface" />
        <QualityDot q={a.quality} live={t("live")} estimated={t("estimated")} />
      </span>
    </>
  );
  const cls = "state flex min-h-16 w-full items-center gap-3 px-4 py-2";
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Compact "line + minutes" chips used on stop cards. */
export function NextChips({ arrivals, max = 4 }: { arrivals: ArrivalInfo[]; max?: number }) {
  const t = useT();
  const { index } = useData();
  const seen = new Set<string>();
  const first: ArrivalInfo[] = [];
  for (const a of arrivals) {
    if (seen.has(a.routeId)) continue;
    seen.add(a.routeId);
    first.push(a);
    if (first.length >= max) break;
  }
  if (!first.length) return <span className="text-sm text-on-surface-variant">{t("noArrivals")}</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {first.map((a) => {
        const r = index?.routesById.get(a.routeId);
        return (
          <span key={a.routeId} className="flex items-center gap-1.5">
            {r && <LineBadge route={r} size="sm" />}
            <EtaText seconds={a.seconds} className="text-sm font-medium text-on-surface" />
          </span>
        );
      })}
    </span>
  );
}
