import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useData, useMediaQuery, useNow, useOnline } from "./data";
import { Icon, type IconName } from "./icons";
import { useT } from "./i18n";
import { MapView, flyTo, zoomMap } from "./MapView";
import { useBackHandler } from "./native/back";
import { haptic } from "./native/haptics";
import { useFocus } from "./routes";
import { HomePanel, SearchPill, SelectedChips } from "./screens/Home";
import { TripBar } from "./screens/Trip";
import { LineScreen } from "./screens/Line";
import { LinesScreen } from "./screens/Lines";
import { StationsScreen } from "./screens/Stations";
import { VehiclesScreen } from "./screens/Vehicles";
import { SavedScreen } from "./screens/Saved";
import { SearchScreen } from "./screens/Search";
import { PhotosScreen } from "./screens/Photos";
import { SettingsScreen } from "./screens/Settings";
import { StopScreen } from "./screens/Stop";
import { VehicleScreen } from "./screens/Vehicle";
import { requestLocation, useStore } from "./store";
import { Button, Fab, LineBadge, Snackbar, cx } from "./ui";
import { fmtAge, hexToCss, isGarageRoute, isUnknownRoute, onColor } from "./lib/format";

type NavLabel = "vehicles" | "lines" | "stations" | "saved";
const NAV: { to: string; icon: IconName; label: NavLabel; count?: "lines" | "vehicles"; match: (p: string) => boolean }[] = [
  { to: "/lines", icon: "route", label: "lines", count: "lines", match: (p) => p.startsWith("/lines") || p.startsWith("/line/") },
  {
    to: "/",
    icon: "bus",
    label: "vehicles",
    count: "vehicles",
    match: (p) => p === "/" || p.startsWith("/vehicle") || p.startsWith("/search"),
  },
  { to: "/stations", icon: "stop", label: "stations", match: (p) => p.startsWith("/stations") },
  { to: "/saved", icon: "bookmark", label: "saved", match: (p) => p.startsWith("/saved") || p.startsWith("/stop/") },
];

/** Lines in service and vehicles drawn on the map, for the nav badges. */
function useNavCounts(): Record<"lines" | "vehicles", number | null> {
  const { snapshot, index } = useData();
  const showGarage = useStore((s) => s.showGarage);
  const showUnknown = useStore((s) => s.showUnknown);
  return useMemo(() => {
    if (!snapshot || !index) return { lines: null, vehicles: null };
    const lines = new Set<string>();
    let vehicles = 0;
    for (const v of snapshot.vehicles) {
      const short = index.routesById.get(v.r)?.short;
      if (isGarageRoute(v.r, short) && !showGarage) continue;
      if (isUnknownRoute(v.r, short) && !showUnknown) continue;
      vehicles++;
      lines.add(v.r);
    }
    return { lines: lines.size, vehicles };
  }, [snapshot, index, showGarage, showUnknown]);
}

function CountBadge({ n }: { n: number | null | undefined }) {
  if (n == null) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-on-primary"
    >
      {n}
    </span>
  );
}

const NAV_H = 80;

/** How far `el` covers the map from the top of the screen, or up from the bottom. */
function useCover<T extends HTMLElement>(edge: "top" | "bottom", setPad: (px: number) => void, watch?: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = -1;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      // An empty top stack still has a top offset. Don't pad the map for a box with no height.
      const covered = edge === "top" ? (rect.height < 1 ? 0 : rect.bottom) : window.innerHeight - rect.top;
      const pad = Math.max(0, Math.round(covered));
      if (pad === last) return;
      last = pad;
      setPad(pad);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      removeEventListener("resize", measure);
      setPad(0);
    };
  }, [edge, setPad, watch]);
  return ref;
}

/** Visible slice of the layout viewport. Shrinks and shifts while the keyboard is open. */
function useVisualViewport() {
  const [box, setBox] = useState(() => ({
    top: 0,
    height: window.innerHeight,
    inner: window.innerHeight,
  }));
  useEffect(() => {
    const measure = () => {
      const vv = window.visualViewport;
      setBox({
        top: vv?.offsetTop ?? 0,
        height: vv?.height ?? window.innerHeight,
        inner: window.innerHeight,
      });
    };
    measure();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    addEventListener("resize", measure);
    return () => {
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      removeEventListener("resize", measure);
    };
  }, []);
  return box;
}

function Content() {
  const desktop = useMediaQuery("(min-width: 840px)");
  return (
    <Routes>
      <Route path="/" element={desktop ? <HomePanel /> : <VehiclesScreen />} />
      <Route path="/lines" element={<LinesScreen />} />
      <Route path="/line/:id" element={<LineScreen />} />
      <Route path="/stop/:id" element={<StopScreen />} />
      <Route path="/vehicle/:id" element={<VehicleScreen />} />
      <Route path="/stations" element={<StationsScreen />} />
      <Route path="/nearby" element={<Navigate to="/stations" replace />} />
      <Route path="/saved" element={<SavedScreen />} />
      <Route path="/search" element={<SearchScreen />} />
      <Route path="/settings" element={<SettingsScreen />} />
      <Route path="/settings/photos" element={<PhotosScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/* ---------- navigation ---------- */

function NavBar() {
  const t = useT();
  const { pathname } = useLocation();
  const focus = useFocus();
  const { snapshot, index } = useData();
  const menuHidden = useStore((s) => s.menuHidden);
  const setMenuHidden = useStore((s) => s.setMenuHidden);
  const vehicle = focus.vehicleId ? snapshot?.vehicles.find((v) => v.id === focus.vehicleId) : undefined;
  const route = vehicle && index ? index.routesById.get(vehicle.r) : undefined;
  const openStation = useStore((s) => s.openStation);
  const counts = useNavCounts();
  // The sheet is hidden for a followed vehicle or for an ungrouped station. The circle brings it back.
  const showBadge = menuHidden && !!(route || openStation);
  // Keep the last line so the circle can shrink away with its number and color intact.
  const badgeRef = useRef(route);
  if (route) badgeRef.current = route;
  const badgeRoute = route ?? badgeRef.current;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!showBadge) {
      setOpen(false);
      return;
    }
    const id = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(id);
  }, [showBadge]);
  const item = (n: (typeof NAV)[number]) => {
    const active = n.match(pathname);
    return (
      <NavLink
        key={n.to}
        to={n.to}
        aria-current={active ? "page" : undefined}
        className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs font-medium text-on-surface-variant"
      >
        <span
          className={cx(
            "state relative grid h-8 w-16 place-items-center rounded-full",
            active && "bg-secondary-container text-on-secondary-container",
          )}
        >
          <Icon name={n.icon} />
          {n.count && <CountBadge n={counts[n.count]} />}
        </span>
        <span className={cx("max-w-full truncate", active && "text-on-surface")}>{t(n.label)}</span>
      </NavLink>
    );
  };
  return (
    <nav
      aria-label={t("menu")}
      className="fixed inset-x-0 bottom-0 z-30 bg-surface-container shadow-elev2"
      style={{ height: `calc(${NAV_H}px + var(--safe-bottom))`, paddingBottom: "var(--safe-bottom)" }}
    >
      <div className="flex items-center pt-3">
        {NAV.slice(0, 2).map(item)}
        <div
          className={cx("flex min-w-0 shrink-0 items-center overflow-hidden", !open && "pointer-events-none")}
          style={{ width: open ? 44 : 0, transition: "width 280ms cubic-bezier(0.2, 0, 0, 1)" }}
        >
          {(badgeRoute || openStation) && (
            <button
              type="button"
              aria-label={t("showDetails")}
              aria-hidden={!open}
              tabIndex={open ? 0 : -1}
              onClick={() => setMenuHidden(false)}
              className="state grid size-11 shrink-0 place-items-center rounded-full text-sm font-bold leading-none tabular-nums"
              style={{
                background: badgeRoute && !openStation ? hexToCss(badgeRoute.color) : "var(--md-primary)",
                color: badgeRoute && !openStation ? onColor(badgeRoute.color) : "var(--md-on-primary)",
                opacity: open ? 1 : 0,
                transform: open ? "none" : "scale(0.6)",
                transition: "transform 280ms cubic-bezier(0.2, 0, 0, 1), opacity 280ms cubic-bezier(0.2, 0, 0, 1)",
              }}
            >
              {badgeRoute && !openStation ? badgeRoute.short : <Icon name="bus" />}
            </button>
          )}
        </div>
        {NAV.slice(2).map(item)}
      </div>
    </nav>
  );
}

function NavRail() {
  const t = useT();
  const { pathname } = useLocation();
  const focus = useFocus();
  const { snapshot, index } = useData();
  const menuHidden = useStore((s) => s.menuHidden);
  const setMenuHidden = useStore((s) => s.setMenuHidden);
  const vehicle = focus.vehicleId ? snapshot?.vehicles.find((v) => v.id === focus.vehicleId) : undefined;
  const route = vehicle && index ? index.routesById.get(vehicle.r) : undefined;
  const counts = useNavCounts();
  const items = [...NAV, { to: "/settings", icon: "settings" as IconName, label: "settings" as const, match: (p: string) => p.startsWith("/settings") }];
  return (
    <nav aria-label={t("menu")} className="z-30 flex w-20 shrink-0 flex-col items-center gap-3 bg-surface py-4">
      {route && menuHidden ? (
        <button
          type="button"
          aria-label={t("showDetails")}
          onClick={() => setMenuHidden(false)}
          className="state mb-2 grid h-12 min-w-12 place-items-center rounded-2xl px-1"
        >
          <LineBadge route={route} size="lg" />
        </button>
      ) : (
        <div className="mb-2 grid size-12 place-items-center rounded-2xl bg-primary text-on-primary" aria-hidden="true">
          <Icon name="bus" />
        </div>
      )}
      {items.map((n, i) => {
        const active = n.match(pathname);
        return (
          <NavLink
            key={n.to}
            to={n.to}
            aria-current={active ? "page" : undefined}
            className={cx("flex w-full flex-col items-center gap-1 text-xs font-medium text-on-surface-variant", i === items.length - 1 && "mt-auto")}
          >
            <span
              className={cx(
                "state relative grid h-8 w-14 place-items-center rounded-full",
                active && "bg-secondary-container text-on-secondary-container",
              )}
            >
              <Icon name={n.icon} />
              {"count" in n && n.count && <CountBadge n={counts[n.count]} />}
            </span>
            <span className={cx(active && "text-on-surface")}>{t(n.label)}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

/* ---------- bottom sheet (phones) ---------- */

type Snap = 0 | 1 | 2;

function BottomSheet({ children, resetKey, onDismiss }: { children: ReactNode; resetKey: string; onDismiss: () => void }) {
  const t = useT();
  const setSheetPad = useStore((s) => s.setSheetPad);
  const sheetRef = useCover<HTMLElement>("bottom", setSheetPad);
  const [snap, setSnap] = useState<Snap>(1);
  const [vh, setVh] = useState(() => window.innerHeight);
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startH: number; lastY: number; lastT: number; v: number } | null>(null);

  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  useEffect(() => setSnap(1), [resetKey]);
  // Android back: first collapse a fully expanded sheet.
  useBackHandler(() => {
    if (snap !== 2) return false;
    setSnap(1);
    return true;
  });

  const avail = vh - NAV_H;
  const heights: Record<Snap, number> = {
    0: Math.min(200, Math.round(avail * 0.3)),
    1: Math.round(avail * 0.55),
    2: avail - 16,
  };
  const h = dragH ?? heights[snap];

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startH: heights[snap], lastY: e.clientY, lastT: e.timeStamp, v: 0 };
    setDragH(heights[snap]);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.v = (d.lastY - e.clientY) / dt; // px per ms, positive = moving up
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    setDragH(Math.max(60, Math.min(heights[2], d.startH + (d.startY - e.clientY))));
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const cur = dragH ?? heights[snap];
    const projected = cur + d.v * 180;
    setDragH(null);
    if (projected < heights[0] * 0.55) return onDismiss();
    const order: Snap[] = [0, 1, 2];
    const best = order.reduce((a, b) => (Math.abs(heights[b] - projected) < Math.abs(heights[a] - projected) ? b : a));
    if (best !== snap) haptic();
    setSnap(best);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") setSnap((s) => Math.min(2, s + 1) as Snap);
    if (e.key === "ArrowDown") setSnap((s) => Math.max(0, s - 1) as Snap);
  };

  return (
    <section
      ref={sheetRef}
      aria-label={t("menu")}
      className="fixed inset-x-0 z-20 flex flex-col overflow-hidden rounded-t-[28px] bg-surface-container-low shadow-elev3"
      style={{
        bottom: `calc(${NAV_H}px + var(--safe-bottom))`,
        height: h,
        transition: dragH === null ? "height 0.28s cubic-bezier(0.2, 0, 0, 1)" : "none",
      }}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label="Sheet height"
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={snap}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="flex h-8 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      >
        <span className="h-1 w-8 rounded-full bg-outline" />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">{children}</div>
    </section>
  );
}

/* ---------- search (phones): grows down from the top, stops above the keyboard ---------- */

function SearchOverlay({ children }: { children: ReactNode }) {
  const t = useT();
  const box = useVisualViewport();
  // The nav stays in view only while the visible area still reaches it. A keyboard covers it.
  const reserveNav = box.top + box.height > box.inner - NAV_H;
  const cut = reserveNav ? NAV_H : 0;
  return (
    <section
      aria-label={t("search")}
      className="search-in fixed inset-x-0 z-20 flex flex-col overflow-hidden bg-surface-container-low"
      style={{
        top: box.top,
        height: `calc(${Math.max(0, box.height - cut)}px - ${reserveNav ? "var(--safe-bottom)" : "0px"})`,
        paddingTop: box.top > 1 ? undefined : "var(--safe-top)",
      }}
    >
      {children}
    </section>
  );
}

/* ---------- banners ---------- */

function LoadingOverlay() {
  const t = useT();
  const { error, loading, refetch } = useData();
  if (!loading) return null;
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-surface/70 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-4 text-center">
        {error ? (
          <>
            <p className="max-w-64 text-on-surface">{t("errorLoading")}</p>
            <Button onClick={refetch}>{t("retry")}</Button>
          </>
        ) : (
          <>
            <div className="size-10 animate-spin rounded-full border-4 border-primary-container border-t-primary" />
            <p className="text-on-surface-variant">{t("loadingData")}</p>
          </>
        )}
      </div>
    </div>
  );
}

function StatusBanner() {
  const t = useT();
  const online = useOnline();
  const { snapshot, error, fetching, loading, refetch } = useData();
  const now = useNow();
  if (loading) return null;
  const age = snapshot ? (now - snapshot.at) / 1000 : Infinity;
  let msg: string | null = null;
  if (!online) msg = t("offline");
  else if (snapshot && (snapshot.stale || age > 60)) msg = t("stale", { t: fmtAge(age) });
  else if (error && !snapshot) msg = t("errorLoading");
  if (!msg) return null;
  return (
    <div
      role="status"
      className="fade-in flex w-fit max-w-full items-center gap-3 self-center rounded-full bg-inverse-surface py-2 pl-4 pr-2 text-sm text-inverse-on-surface shadow-elev3"
    >
      <span>{msg}</span>
      {online && (
        <button type="button" onClick={refetch} className="state rounded-full px-3 py-1 font-medium text-inverse-primary">
          {fetching ? "..." : t("retry")}
        </button>
      )}
    </div>
  );
}

/* ---------- floating map controls ---------- */

function MapControls({ desktop }: { desktop: boolean }) {
  const t = useT();
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const onLocate = () => {
    if (me) flyTo(me.lat, me.lon, 15.5);
    requestLocation((m) => flyTo(m.lat, m.lon, 15.5));
  };
  const sheetPad = useStore((s) => s.sheetPad);
  // On phones the buttons ride just above the bottom sheet (or the nav bar when no sheet is open).
  const bottom = `calc(${Math.max(sheetPad, NAV_H)}px + var(--safe-bottom) + 16px)`;
  return (
    <div
      className={cx("absolute right-3 z-10 flex flex-col items-end gap-3", desktop && "top-4")}
      style={desktop ? undefined : { bottom, transition: "bottom 0.28s cubic-bezier(0.2, 0, 0, 1)" }}
    >
      {desktop && (
        <div className="flex flex-col overflow-hidden rounded-2xl bg-surface-container-high shadow-elev2">
          <button type="button" aria-label={t("zoomIn")} onClick={() => zoomMap(1)} className="state grid size-12 place-items-center">
            <Icon name="add" />
          </button>
          <button
            type="button"
            aria-label={t("zoomOut")}
            onClick={() => zoomMap(-1)}
            className="state grid size-12 place-items-center border-t border-outline-variant"
          >
            <span className="h-0.5 w-4 rounded bg-current" />
          </button>
        </div>
      )}
      <Fab icon="locate" label={t("locate")} onClick={onLocate} busy={locating} active={!!me} />
    </div>
  );
}

/* ---------- keyboard shortcuts ---------- */

function useShortcuts() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const focus = useFocus();
  const startFollow = useStore((s) => s.startFollow);
  const handler = useCallback(
    (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
      if (e.key === "Escape") {
        if (typing) el.blur();
        else if (pathname !== "/") navigate("/");
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        navigate("/search");
      } else if (e.key.toLowerCase() === "f" && focus.vehicleId) {
        startFollow(focus.vehicleId);
      } else if (e.key.toLowerCase() === "l") {
        requestLocation((m) => flyTo(m.lat, m.lon, 15.5));
      }
    },
    [navigate, pathname, focus.vehicleId, startFollow],
  );
  useEffect(() => {
    addEventListener("keydown", handler);
    return () => removeEventListener("keydown", handler);
  }, [handler]);
}

/* ---------- shell ---------- */

export function Shell() {
  const desktop = useMediaQuery("(min-width: 840px)");
  const setTopPad = useStore((s) => s.setTopPad);
  const topRef = useCover<HTMLDivElement>("top", setTopPad, desktop);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useShortcuts();

  // Reset a stale "follow" when leaving the vehicle it belongs to.
  const focus = useFocus();
  const follow = useStore((s) => s.follow);
  const setFollow = useStore((s) => s.setFollow);
  const menuHidden = useStore((s) => s.menuHidden);
  const setMenuHidden = useStore((s) => s.setMenuHidden);
  const setTrip = useStore((s) => s.setTrip);
  const { snapshot, index } = useData();
  const dynamicMapColor = useStore((s) => s.dynamicMapColor);
  const dynamicLineColor = useStore((s) => s.dynamicLineColor);
  const setTrackAccent = useStore((s) => s.setTrackAccent);
  useEffect(() => {
    if (follow && follow !== focus.vehicleId) setFollow(null);
  }, [follow, focus.vehicleId, setFollow]);
  useEffect(() => {
    const vehicleRoute =
      dynamicMapColor && focus.vehicleId && index
        ? index.routesById.get(snapshot?.vehicles.find((v) => v.id === focus.vehicleId)?.r ?? "")
        : undefined;
    const lineRoute = dynamicLineColor && focus.lineId && index ? index.routesById.get(focus.lineId) : undefined;
    const route = vehicleRoute ?? lineRoute;
    const next = route ? hexToCss(route.color) : null;
    if (useStore.getState().trackAccent !== next) setTrackAccent(next);
  }, [dynamicMapColor, dynamicLineColor, focus.vehicleId, focus.lineId, snapshot, index, setTrackAccent]);
  // Changing tab closes an ungrouped station and brings the sheet back.
  const setOpenStation = useStore((s) => s.setOpenStation);
  useEffect(() => {
    setOpenStation(null);
    if (!pathname.startsWith("/vehicle/")) setMenuHidden(false);
  }, [pathname, setOpenStation, setMenuHidden]);
  // A different vehicle (or none) starts with its menu open and no trip carried over.
  useEffect(() => {
    setMenuHidden(false);
    setTrip(null);
  }, [focus.vehicleId, setMenuHidden, setTrip]);
  // Android back reopens the vehicle menu while it is hidden. The stop picker registers later and wins.
  useBackHandler(() => {
    if (!menuHidden) return false;
    setMenuHidden(false);
    return true;
  });

  const isSearch = pathname === "/search";

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-surface">
      {desktop && <NavRail />}
      {desktop && !menuHidden && (
        <div className="flex h-full min-h-0 w-[min(412px,calc(100%-5rem))] min-w-0 shrink flex-col py-3 pr-3">
          <aside className="z-20 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-3xl bg-surface-container-low shadow-elev1">
            <div key={pathname} className="fade-in scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto">
              <Content />
            </div>
          </aside>
        </div>
      )}
      <main className="relative min-w-0 flex-1">
        <MapView />
        {!desktop && (
          <div ref={topRef} className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 px-3 pt-[calc(var(--safe-top)+12px)]">
            <div className="pointer-events-auto">{focus.vehicleId ? <TripBar /> : <SearchPill />}</div>
            {!focus.vehicleId && (
              <div className="pointer-events-auto">
                <SelectedChips />
              </div>
            )}
            <div className="pointer-events-auto flex flex-col">
              <StatusBanner />
            </div>
          </div>
        )}
        {desktop && (
          <div ref={topRef} className="pointer-events-none absolute top-4 right-20 left-4 z-10 flex flex-col items-center gap-2">
            {focus.vehicleId && (
              <div className="pointer-events-auto w-full max-w-[480px]">
                <TripBar />
              </div>
            )}
            <div className="pointer-events-auto">
              <StatusBanner />
            </div>
          </div>
        )}
        <MapControls desktop={desktop} />
        <LoadingOverlay />
      </main>
      {!desktop && isSearch && (
        <SearchOverlay>
          <div key={pathname} className="flex min-h-0 flex-1 flex-col">
            <Content />
          </div>
        </SearchOverlay>
      )}
      {!desktop && !isSearch && !menuHidden && (
        <BottomSheet resetKey={pathname} onDismiss={() => navigate("/")}>
          <div key={pathname} className="fade-in">
            <Content />
          </div>
        </BottomSheet>
      )}
      {!desktop && <NavBar />}
      <Snackbar />
    </div>
  );
}
