import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { haversine } from "../../shared/geo";
import { etaSeconds, stopIndexFrom, suggestBoarding, tripProgress, type TripPhase } from "../../shared/trip";
import type { RouteInfo } from "../../shared/types";
import { useData, useMediaQuery, useNow } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { etaMinutes, fmtDist, fmtEta, hexToCss, norm, onColor } from "../lib/format";
import { useBackHandler } from "../native/back";
import { haptic } from "../native/haptics";
import { useFocus } from "../routes";
import { requestLocation, useStore, type Lang } from "../store";
import { Button, IconButton, LineBadge } from "../ui";
import { EtaText } from "./common";

const ART_W = 360;
const ART_H = 132;
const TRACK_Y = 100;

function stopsAhead(stops: readonly string[], minIdx: number): { id: string; index: number }[] {
  const seen = new Set<string>();
  const out: { id: string; index: number }[] = [];
  for (let i = Math.max(0, minIdx); i < stops.length; i++) {
    const id = stops[i];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, index: i });
  }
  return out;
}

function clockAt(now: number, sec: number, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ro" ? "ro-RO" : "en-GB", { hour: "2-digit", minute: "2-digit" }).format(
    new Date(now + sec * 1000),
  );
}

/** Large countdown. Under a minute reads as "now", matching the rest of the app. */
function BigEta({ sec }: { sec: number | undefined }) {
  const t = useT();
  if (sec == null) return <span className="text-4xl font-medium leading-none">–</span>;
  if (sec < 45) return <span className="text-4xl font-medium leading-none">{t("now")}</span>;
  const m = etaMinutes(sec);
  if (m >= 60) return <span className="text-3xl font-medium leading-none tabular-nums">{fmtEta(sec, t("now"))}</span>;
  return (
    <span className="text-4xl font-medium leading-none tabular-nums">
      {m}
      <span className="ml-1 text-base font-normal text-on-surface-variant">min</span>
    </span>
  );
}

function LineButton({ route }: { route: RouteInfo | undefined }) {
  const t = useT();
  const setMenuHidden = useStore((s) => s.setMenuHidden);
  return (
    <button
      type="button"
      aria-label={t("showDetails")}
      onClick={() => setMenuHidden(false)}
      className="state grid h-12 min-w-12 shrink-0 place-items-center rounded-2xl px-1 text-primary"
    >
      {route ? <LineBadge route={route} size="lg" /> : <Icon name="bus" />}
    </button>
  );
}

/** Where the vehicle sits between the rider and the destination, as fractions of the art. */
function journeyLayout(stopDist: readonly number[], vehDist: number, fromIdx: number, toIdx: number) {
  const boardD = stopDist[fromIdx] ?? 0;
  const destD = stopDist[toIdx] ?? boardD;
  const vehD = vehDist >= 0 ? vehDist : boardD;
  const origin = Math.min(vehD, boardD);
  const span = Math.max(destD - origin, 1);
  const frac = (d: number) => Math.min(1, Math.max(0, (d - origin) / span));
  const stops: number[] = [];
  for (let i = fromIdx; i <= toIdx; i++) {
    const d = stopDist[i];
    if (d != null) stops.push(frac(d));
  }
  return { veh: frac(vehD), board: frac(boardD), dest: frac(destD), stops };
}

function JourneyArt({
  dark,
  color,
  veh,
  board,
  dest,
  stops,
}: {
  dark: boolean;
  color: string;
  veh: number;
  board: number;
  dest: number;
  stops: number[];
}) {
  const gid = useId().replace(/:/g, "");
  const x = (f: number) => 32 + Math.min(1, Math.max(0, f)) * (328 - 32);
  const vx = x(veh);
  const bx = x(board);
  const dx = x(dest);
  const skyTop = dark ? "var(--md-surface-container-high)" : "var(--md-primary-container)";
  return (
    <div className="relative mt-2" aria-hidden="true">
      <svg viewBox={`0 0 ${ART_W} ${ART_H}`} className="block h-auto w-full" style={{ color: hexToCss(color) }}>
        <defs>
          <linearGradient id={`${gid}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={skyTop} />
            <stop offset="1" stopColor="var(--md-surface-container-low)" />
          </linearGradient>
        </defs>
        <rect width={ART_W} height={ART_H} rx="20" fill={`url(#${gid}-sky)`} />
        {dark ? (
          <path d="M288 18a13 13 0 1 0 12 20 10 10 0 1 1-12-20z" fill="var(--md-surface-container-lowest)" />
        ) : (
          <>
            <circle cx="304" cy="30" r="16" fill="var(--md-tertiary-container)" />
            <circle cx="304" cy="30" r="8" fill="var(--md-tertiary)" />
          </>
        )}
        <g fill="var(--md-tertiary-container)">
          <rect x="20" y="64" width="16" height="34" rx="4" />
          <rect x="40" y="48" width="12" height="50" rx="4" />
          <rect x="56" y="58" width="18" height="40" rx="4" />
        </g>
        <g fill="var(--md-secondary-container)">
          <rect x="176" y="56" width="14" height="40" rx="4" />
          <rect x="194" y="42" width="22" height="54" rx="4" />
          <rect x="220" y="62" width="12" height="34" rx="4" />
        </g>
        <ellipse cx="78" cy="128" rx="108" ry="38" fill="var(--md-primary-container)" />
        <ellipse cx="230" cy="136" rx="150" ry="46" fill="var(--md-tertiary-container)" />
        <ellipse cx="340" cy="128" rx="70" ry="32" fill="var(--md-secondary-container)" />
        {bx - vx > 6 && (
          <line
            x1={vx}
            y1={TRACK_Y}
            x2={bx}
            y2={TRACK_Y}
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="1.5 10"
          />
        )}
        <line
          x1={Math.min(bx, dx)}
          y1={TRACK_Y}
          x2={Math.max(bx, dx)}
          y2={TRACK_Y}
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
        />
        {stops.map((f, i) => {
          const sx = x(f);
          if (Math.abs(sx - bx) < 10 || Math.abs(sx - dx) < 10) return null;
          return <circle key={i} cx={sx} cy={TRACK_Y} r="3.5" fill="var(--md-surface)" stroke="currentColor" strokeWidth="2.5" />;
        })}
        <g transform={`translate(${bx} ${TRACK_Y})`}>
          <path d="M0 2c-7-9-8-14-8-18a8 8 0 0 1 16 0c0 4-1 9-8 18z" fill="currentColor" />
          <circle cy="-16" r="3" fill="var(--md-surface)" />
        </g>
        <g transform={`translate(${dx} ${TRACK_Y - 26})`}>
          <path d="M1 0v28" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M2 1h16l-4 6 4 6H2z" fill="var(--md-tertiary)" />
        </g>
      </svg>
      <div
        className="absolute grid h-8 w-11 place-items-center rounded-lg shadow-elev2 transition-[left] duration-700 ease-out"
        style={{
          left: `${(vx / ART_W) * 100}%`,
          top: `${(TRACK_Y / ART_H) * 100}%`,
          transform: "translate(-50%, -130%)",
          background: hexToCss(color),
          color: onColor(color),
        }}
      >
        <Icon name="bus" size={18} />
      </div>
    </div>
  );
}

interface StopChoice {
  id: string;
  name: string;
  seconds?: number;
  meters?: number;
}

function PickerBack({ onClose }: { onClose: () => void }) {
  useBackHandler(() => {
    onClose();
    return true;
  });
  return null;
}

function StopPicker({
  desktop,
  title,
  choices,
  suggestedId,
  showLocate,
  locError,
  onPick,
  onClose,
}: {
  desktop: boolean;
  title: string;
  choices: StopChoice[];
  suggestedId?: string;
  showLocate: boolean;
  locError: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const nq = norm(q);
  const shown = choices.filter((c) => !nq || norm(c.name).includes(nq));
  const pinned = suggestedId ? shown.filter((c) => c.id === suggestedId) : [];
  const rest = suggestedId ? shown.filter((c) => c.id !== suggestedId) : shown;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const row = (c: StopChoice, suggested: boolean) => (
    <li key={c.id}>
      <button type="button" onClick={() => onPick(c.id)} className="state flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base text-on-surface">{c.name}</span>
          {(suggested || c.meters != null) && (
            <span className="block truncate text-sm text-on-surface-variant">
              {suggested ? t("suggestedNearest") : ""}
              {suggested && c.meters != null ? " · " : ""}
              {c.meters != null ? fmtDist(c.meters) : ""}
            </span>
          )}
        </span>
        {c.seconds != null ? (
          <EtaText seconds={c.seconds} className="text-base font-medium text-on-surface" />
        ) : (
          <span className="text-on-surface-variant">–</span>
        )}
      </button>
    </li>
  );

  const body = (
    <div
      className={
        desktop
          ? "absolute inset-x-0 top-[calc(100%+8px)] z-30 flex max-h-80 flex-col overflow-hidden rounded-[28px] bg-surface-container-high shadow-elev3"
          : "fixed inset-0 z-50 flex flex-col bg-surface"
      }
      style={desktop ? undefined : { paddingTop: "var(--safe-top)", paddingBottom: "var(--safe-bottom)" }}
    >
      <PickerBack onClose={onClose} />
      <div className="flex h-16 shrink-0 items-center gap-1 px-2">
        <IconButton icon="back" label={t("back")} onClick={onClose} />
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={title}
          aria-label={t("searchStops")}
          className="h-12 min-w-0 flex-1 rounded-full bg-surface-container px-5 text-base outline-none focus:ring-2 focus:ring-primary"
        />
      </div>
      {showLocate && (
        <button type="button" onClick={() => requestLocation()} className="state flex min-h-14 w-full items-center gap-3 px-4 text-left text-primary">
          <Icon name="locate" />
          <span className="text-base font-medium">{t("useLocationToSuggest")}</span>
        </button>
      )}
      {locError && <p className="px-4 pb-2 text-sm text-error">{t("locationDenied")}</p>}
      {shown.length === 0 && <p className="px-4 py-6 text-on-surface-variant">{t("noResults")}</p>}
      <ul aria-label={t("stops")} className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-2">
        {pinned.map((c) => row(c, true))}
        {rest.map((c) => row(c, false))}
      </ul>
    </div>
  );
  return desktop ? body : createPortal(body, document.body);
}

/** Search-style bar for boarding and destination while a vehicle is open. */
export function TripBar() {
  const t = useT();
  const navigate = useNavigate();
  const desktop = useMediaQuery("(min-width: 840px)");
  const focus = useFocus();
  const { snapshot, index, bundle } = useData();
  const now = useNow();
  const lang = useStore((s) => s.lang);
  const me = useStore((s) => s.me);
  const locError = useStore((s) => s.locError);
  const trip = useStore((s) => s.trip);
  const setTrip = useStore((s) => s.setTrip);
  const dark = useStore((s) => s.dark);
  const setTopPad = useStore((s) => s.setTopPad);
  const [picker, setPicker] = useState<"from" | "to" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const phaseSeen = useRef<TripPhase | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let last = -1;
    const measure = () => {
      const bottom = Math.round(el.getBoundingClientRect().bottom + 12);
      if (bottom === last) return;
      last = bottom;
      setTopPad(bottom);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      setTopPad(0);
    };
  }, [setTopPad]);

  const id = focus.vehicleId;
  const v = id && snapshot ? snapshot.vehicles.find((x) => x.id === id) : undefined;
  const route = v && index ? index.routesById.get(v.r) : undefined;
  const pattern = v && bundle && v.p >= 0 ? bundle.patterns[v.p] : undefined;
  const mine = trip?.vehicleId === v?.id ? trip : null;
  const fromId = mine?.from ?? null;
  const toId = mine?.to ?? null;
  const fromIdx = v && pattern && fromId ? stopIndexFrom(pattern.stops, fromId, v.ni) : -1;
  const toIdx = pattern && toId && fromIdx >= 0 ? stopIndexFrom(pattern.stops, toId, fromIdx + 1) : -1;
  const age = v ? Math.max(0, (now - v.ts) / 1000) : 0;
  const progress = v && pattern && fromIdx >= 0 ? tripProgress(v, pattern, fromIdx, toIdx, age) : null;
  const suggestion =
    v && pattern && index && me && !fromId ? suggestBoarding(v.ni, pattern.stops, index.stopsById, me) : null;

  useEffect(() => {
    const phase = progress?.phase ?? null;
    if (phase === "alight" && phaseSeen.current !== "alight") haptic();
    phaseSeen.current = phase;
  }, [progress?.phase]);

  const nameOf = (sid: string | null) => (sid && index?.stopsById.get(sid)?.name) || "";
  const fromName = nameOf(fromId);
  const toName = nameOf(toId);
  const closePicker = () => setPicker(null);

  const choices = useMemo<StopChoice[]>(() => {
    if (!v || !pattern || !index || !picker) return [];
    const min = picker === "to" && fromIdx >= 0 ? fromIdx + 1 : v.ni;
    const ageS = Math.max(0, (now - v.ts) / 1000);
    return stopsAhead(pattern.stops, min).map(({ id: sid, index: i }) => {
      const stop = index.stopsById.get(sid);
      return {
        id: sid,
        name: stop?.name ?? sid,
        seconds: etaSeconds(v.e, v.ni, i, ageS),
        meters: me && stop ? haversine(me.lat, me.lon, stop.lat, stop.lon) : undefined,
      };
    });
  }, [picker, v, pattern, index, fromIdx, now, me]);

  if (!id) return null;

  const pickFrom = (stopId: string) => {
    if (!v || !pattern) return;
    const idx = stopIndexFrom(pattern.stops, stopId, v.ni);
    const keepTo = toId && idx >= 0 && stopIndexFrom(pattern.stops, toId, idx + 1) >= 0 ? toId : null;
    setTrip({ vehicleId: v.id, from: stopId, to: keepTo });
    setPicker(null);
  };
  const pickTo = (stopId: string) => {
    if (!v) return;
    setTrip({ vehicleId: v.id, from: fromId, to: stopId });
    setPicker(null);
  };
  const clearTrip = () => {
    if (!v) return;
    setTrip({ vehicleId: v.id, from: null, to: null });
  };
  const openFrom = () => {
    if (!me) requestLocation();
    setPicker("from");
  };

  const exit = (
    <IconButton icon="close" label={t("close")} onClick={() => navigate("/")} />
  );

  let body: ReactNode;
  if (!v || !index) {
    body = (
      <div className="flex items-center gap-1 py-1 pr-1 pl-1">
        <LineButton route={route} />
        <p className="min-w-0 flex-1 truncate px-2 text-sm text-on-surface-variant">
          {snapshot ? t("vehicleNotFound") : t("loadingData")}
        </p>
        {exit}
      </div>
    );
  } else if (!pattern) {
    body = (
      <div className="flex items-center gap-1 py-1 pr-1 pl-1">
        <LineButton route={route} />
        <p className="min-w-0 flex-1 truncate px-2 text-sm text-on-surface-variant">{t("noRouteData")}</p>
        {exit}
      </div>
    );
  } else if (toIdx >= 0 && progress && progress.phase !== "passed") {
    const layout = journeyLayout(pattern.stopDist, v.d, fromIdx, toIdx);
    const nextName = nameOf(pattern.stops[progress.nextIdx] ?? null);
    const time = progress.secsToDest != null ? fmtEta(progress.secsToDest, t("now")) : "–";
    let phaseLabel = t("arrived");
    if (progress.phase === "alight") phaseLabel = t("getOffNext");
    else if (progress.phase === "riding") phaseLabel = t("getOffIn", { n: progress.stopsToDest, t: time });
    else if (progress.phase === "waiting") {
      phaseLabel =
        progress.secsToBoard != null && progress.secsToBoard < 45
          ? t("boardAt", { x: fromName })
          : t("boardIn", { t: progress.secsToBoard != null ? fmtEta(progress.secsToBoard, t("now")) : "–", x: fromName });
    }
    body = (
      <div className="p-2">
        <div className="flex items-start gap-1">
          <LineButton route={route} />
          <button type="button" onClick={() => setPicker("to")} className="state min-w-0 flex-1 rounded-2xl px-2 py-1 text-left">
            <h2 className="truncate text-lg font-medium text-on-surface">{t("toStop", { x: toName })}</h2>
            {progress.secsToDest != null && (
              <p className="truncate text-sm text-on-surface-variant">{t("arriveAt", { t: clockAt(now, progress.secsToDest, lang) })}</p>
            )}
          </button>
          <div className="px-2 pt-1 text-right">
            <BigEta sec={progress.secsToDest} />
          </div>
          {exit}
        </div>
        {route && (
          <JourneyArt dark={dark} color={route.color} veh={layout.veh} board={layout.board} dest={layout.dest} stops={layout.stops} />
        )}
        <button
          type="button"
          onClick={progress.phase === "waiting" ? openFrom : () => setPicker("to")}
          className={
            progress.phase === "alight"
              ? "state mt-2 w-full rounded-xl px-3 py-2 text-left text-base font-medium text-tertiary"
              : "state mt-2 w-full rounded-xl px-3 py-2 text-left text-sm text-on-surface"
          }
          aria-live="polite"
        >
          {phaseLabel}
          {progress.phase === "riding" && nextName && (
            <span className="mt-0.5 block truncate text-on-surface-variant">{nextName}</span>
          )}
        </button>
        <div className="px-1">
          <Button variant="text" onClick={clearTrip}>
            {t("clearTrip")}
          </Button>
        </div>
      </div>
    );
  } else if (fromId && (fromIdx < 0 || progress?.phase === "passed")) {
    body = (
      <div className="p-2">
        <div className="flex items-center gap-1">
          <LineButton route={route} />
          <p className="min-w-0 flex-1 px-2 text-sm text-on-surface">{t("passedStop", { x: fromName })}</p>
          {exit}
        </div>
        <div className="px-2 pt-1">
          <Button variant="filled" icon="search" onClick={openFrom}>
            {t("pickStart")}
          </Button>
        </div>
      </div>
    );
  } else if (fromId && progress) {
    const away = progress.stopsToBoard === 1 ? t("oneStopAway") : t("stopsAway", { n: progress.stopsToBoard });
    const moreAhead = fromIdx < pattern.stops.length - 1;
    body = (
      <div className="p-2">
        <div className="flex items-center gap-1">
          <LineButton route={route} />
          <button type="button" onClick={openFrom} className="state min-w-0 flex-1 rounded-2xl px-2 py-1 text-left">
            <BigEta sec={progress.secsToBoard} />
            <p className="truncate text-sm text-on-surface-variant">
              {away} · {t("fromStop", { x: fromName })}
            </p>
          </button>
          {exit}
        </div>
        <div className="flex flex-wrap items-center gap-1 px-1 pt-1">
          {moreAhead && (
            <Button variant="filled" icon="stop" onClick={() => setPicker("to")}>
              {t("addDest")}
            </Button>
          )}
          <Button variant="text" onClick={clearTrip}>
            {t("clearTrip")}
          </Button>
        </div>
      </div>
    );
  } else {
    const suggestedName = suggestion ? nameOf(suggestion.stopId) : "";
    body = (
      <div className="py-1 pr-1 pl-1">
        <div className="flex items-center gap-1">
          <LineButton route={route} />
          <button
            type="button"
            onClick={openFrom}
            className="state flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full px-2 text-left text-on-surface-variant"
          >
            <Icon name="search" />
            <span className="truncate text-base">{t("pickStart")}</span>
          </button>
          {exit}
        </div>
        {suggestion && suggestedName && (
          <div className="px-2 pt-1 pb-1">
            <p className="px-1 pb-1 text-xs text-on-surface-variant">{t("suggestedNearest")}</p>
            <button
              type="button"
              onClick={() => pickFrom(suggestion.stopId)}
              className="state inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-secondary-container px-3 text-sm font-medium text-on-secondary-container"
            >
              <Icon name="nearMe" size={16} />
              <span className="truncate">
                {t("boardAt", { x: suggestedName })} · {fmtDist(suggestion.meters)}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      <div className="rounded-[28px] bg-surface-container-high shadow-elev3">{body}</div>
      {picker && v && (
        <StopPicker
          desktop={desktop}
          title={picker === "to" ? t("addDest") : t("pickStart")}
          choices={choices}
          suggestedId={picker === "from" ? suggestion?.stopId : undefined}
          showLocate={picker === "from" && !me}
          locError={picker === "from" && locError}
          onPick={picker === "to" ? pickTo : pickFrom}
          onClose={closePicker}
        />
      )}
    </div>
  );
}
