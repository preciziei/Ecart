import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useData, useMediaQuery, useNow, useOnline } from "./data";
import { Icon, type IconName } from "./icons";
import { useT } from "./i18n";
import { MapView, flyTo, zoomMap } from "./MapView";
import { useBackHandler } from "./native/back";
import { haptic } from "./native/haptics";
import { useFocus } from "./routes";
import { SearchPill, SelectedChips } from "./screens/Home";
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
import { COLLAPSED_PX, detentVisible, settleSheet, sheetDetents, type Detent } from "./sheet";
import { Button, Fab, IconButton, LineBadge, Snackbar, cx } from "./ui";
import { fmtAge, hexToCss, onColor } from "./lib/format";

const DETAIL = /^\/(line|stop|vehicle|settings)(\/|$)/;
const SHEET_EASE = "transform 0.28s cubic-bezier(0.2, 0, 0, 1)";

const NEXT_DETENT: Record<Detent, Detent> = {
  collapsed: "half",
  half: "expanded",
  expanded: "collapsed",
};

/** Active phone tab steps closed, half, full. Desktop toggles the side panel. A closed sheet opens when switching tabs. */
function onNavClick(e: { preventDefault: () => void }, active: boolean, desktop: boolean) {
  const { panel, setPanel, menuHidden, setMenuHidden } = useStore.getState();
  if (active) {
    e.preventDefault();
    if (!desktop && menuHidden) {
      setMenuHidden(false);
      setPanel("half");
      return;
    }
    setPanel(desktop ? (panel === "collapsed" ? "half" : "collapsed") : NEXT_DETENT[panel]);
    return;
  }
  if (panel === "collapsed") setPanel("half");
}

function showVehicleMenu() {
  const { setMenuHidden, setPanel } = useStore.getState();
  setMenuHidden(false);
  setPanel("expanded");
}

type NavLabel = "vehicles" | "lines" | "stations" | "saved";
const NAV: { to: string; icon: IconName; label: NavLabel; match: (p: string) => boolean }[] = [
  { to: "/lines", icon: "route", label: "lines", match: (p) => p.startsWith("/lines") || p.startsWith("/line/") },
  { to: "/", icon: "bus", label: "vehicles", match: (p) => p === "/" || p.startsWith("/vehicle") },
  { to: "/stations", icon: "stop", label: "stations", match: (p) => p.startsWith("/stations") },
  { to: "/saved", icon: "bookmark", label: "saved", match: (p) => p.startsWith("/saved") || p.startsWith("/stop/") },
];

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
  return (
    <Routes>
      <Route path="/" element={<VehiclesScreen />} />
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
  const vehicle = focus.vehicleId ? snapshot?.vehicles.find((v) => v.id === focus.vehicleId) : undefined;
  const route = vehicle && index ? index.routesById.get(vehicle.r) : undefined;
  // The sheet is hidden for a followed vehicle. The circle brings it back.
  const showBadge = menuHidden && !!route;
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
        onClick={(e) => onNavClick(e, active, false)}
        className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs font-medium text-on-surface-variant"
      >
        <span
          className={cx(
            "state relative grid h-8 w-16 place-items-center rounded-full",
            active && "bg-secondary-container text-on-secondary-container",
          )}
        >
          <Icon name={n.icon} />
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
          {badgeRoute && (
            <button
              type="button"
              aria-label={t("showDetails")}
              aria-hidden={!open}
              tabIndex={open ? 0 : -1}
              onClick={showVehicleMenu}
              className="state grid size-11 shrink-0 place-items-center rounded-full text-sm font-bold leading-none tabular-nums"
              style={{
                background: hexToCss(badgeRoute.color),
                color: onColor(badgeRoute.color),
                opacity: open ? 1 : 0,
                transform: open ? "none" : "scale(0.6)",
                transition: "transform 280ms cubic-bezier(0.2, 0, 0, 1), opacity 280ms cubic-bezier(0.2, 0, 0, 1)",
              }}
            >
              {badgeRoute.short}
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
  const vehicle = focus.vehicleId ? snapshot?.vehicles.find((v) => v.id === focus.vehicleId) : undefined;
  const route = vehicle && index ? index.routesById.get(vehicle.r) : undefined;
  const items = [...NAV, { to: "/settings", icon: "settings" as IconName, label: "settings" as const, match: (p: string) => p.startsWith("/settings") }];
  return (
    <nav aria-label={t("menu")} className="z-30 flex w-20 shrink-0 flex-col items-center gap-3 bg-surface py-4">
      {route && menuHidden ? (
        <button
          type="button"
          aria-label={t("showDetails")}
          onClick={showVehicleMenu}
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
            onClick={(e) => onNavClick(e, active, true)}
            className={cx("flex w-full flex-col items-center gap-1 text-xs font-medium text-on-surface-variant", i === items.length - 1 && "mt-auto")}
          >
            <span
              className={cx(
                "state relative grid h-8 w-14 place-items-center rounded-full",
                active && "bg-secondary-container text-on-secondary-container",
              )}
            >
              <Icon name={n.icon} />
            </span>
            <span className={cx(active && "text-on-surface")}>{t(n.label)}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

/** Resolved pixel height of a `env()` custom property. */
function useInset(variable: "--safe-top" | "--safe-bottom") {
  const [px, setPx] = useState(0);
  useLayoutEffect(() => {
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;height:0";
    el.style.height = `var(${variable})`;
    document.documentElement.appendChild(el);
    const read = () => setPx(el.getBoundingClientRect().height);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    addEventListener("resize", read);
    return () => {
      ro.disconnect();
      removeEventListener("resize", read);
      el.remove();
    };
  }, [variable]);
  return px;
}

/* ---------- bottom sheet (phones) ---------- */

const DETENT_VALUE: Record<Detent, number> = { collapsed: 0, half: 1, expanded: 2 };

type Drag = {
  pointerId: number;
  startY: number;
  startVisible: number;
  lastY: number;
  lastT: number;
  v: number;
  visible: number;
  dragging: boolean;
};

function resist(next: number, min: number, max: number) {
  if (next < min) return min - (min - next) * 0.2;
  if (next > max) return max + (next - max) * 0.2;
  return next;
}

function BottomSheet({ children }: { children: ReactNode }) {
  const t = useT();
  const panel = useStore((s) => s.panel);
  const setPanel = useStore((s) => s.setPanel);
  const setSheetPad = useStore((s) => s.setSheetPad);
  const setSheetDragging = useStore((s) => s.setSheetDragging);
  const box = useVisualViewport();
  const safeTop = useInset("--safe-top");
  const safeBottom = useInset("--safe-bottom");
  const sheetRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);

  const navTop = box.inner - NAV_H - safeBottom;
  const sheetBottomY = Math.min(box.top + box.height, navTop);
  const sheetTopLimit = box.top + (box.top > 1 ? 0 : safeTop);
  const slot = Math.max(COLLAPSED_PX, Math.round(sheetBottomY - sheetTopLimit));
  const bottomOffset = Math.round(box.inner - sheetBottomY);
  const slotRef = useRef(slot);
  const bottomRef = useRef(bottomOffset);
  const panelRef = useRef(panel);
  const padRaf = useRef(0);
  const pendingVisible = useRef(0);
  slotRef.current = slot;
  bottomRef.current = bottomOffset;
  panelRef.current = panel;

  const paint = (visible: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.style.transition = animate && !reduce ? SHEET_EASE : "none";
    el.style.transform = `translateY(${Math.max(0, slotRef.current - visible)}px)`;
  };
  const publishNow = (visible: number) => {
    pendingVisible.current = visible;
    if (padRaf.current) cancelAnimationFrame(padRaf.current);
    padRaf.current = 0;
    setSheetPad(Math.round(bottomRef.current + visible));
  };
  const publish = (visible: number) => {
    pendingVisible.current = visible;
    if (padRaf.current) return;
    padRaf.current = requestAnimationFrame(() => {
      padRaf.current = 0;
      setSheetPad(Math.round(bottomRef.current + pendingVisible.current));
    });
  };

  useLayoutEffect(() => {
    if (drag.current?.dragging) return;
    const visible = detentVisible(panel, slot);
    paint(visible, true);
    publishNow(visible);
  }, [panel, slot, bottomOffset, setSheetPad]);

  useEffect(
    () => () => {
      if (padRaf.current) cancelAnimationFrame(padRaf.current);
      useStore.getState().setSheetDragging(false);
    },
    [],
  );

  // Android back steps expanded to half, then half to the handle, then leaves the screen.
  useBackHandler(() => {
    if (panel === "expanded") {
      setPanel("half");
      return true;
    }
    if (panel === "half") {
      setPanel("collapsed");
      return true;
    }
    return false;
  });

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !d.dragging || d.pointerId !== e.pointerId) return;
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.v = (d.lastY - e.clientY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    const raw = d.startVisible + (d.startY - e.clientY);
    const detents = sheetDetents(slotRef.current);
    d.visible = resist(raw, detents.collapsed, detents.expanded);
    paint(d.visible, false);
    publish(d.visible);
  };

  const finish = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (!d.dragging) return;
    if (Math.abs(d.visible - d.startVisible) > 4) suppressClick.current = true;
    setDragging(false);
    setSheetDragging(false);
    const next = settleSheet(d.visible, d.v, sheetDetents(slotRef.current));
    const visible = detentVisible(next, slotRef.current);
    paint(visible, true);
    publishNow(visible);
    if (next !== panelRef.current) haptic();
    setPanel(next);
  };

  const onHandleDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const visible = detentVisible(panelRef.current, slotRef.current);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startVisible: visible,
      lastY: e.clientY,
      lastT: e.timeStamp,
      v: 0,
      visible,
      dragging: true,
    };
    setDragging(true);
    setSheetDragging(true);
    paint(visible, false);
  };

  const onBodyDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("input, textarea")) return;
    const visible = detentVisible(panelRef.current, slotRef.current);
    drag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startVisible: visible,
      lastY: e.clientY,
      lastT: e.timeStamp,
      v: 0,
      visible,
      dragging: false,
    };
  };

  const onBodyMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (d.dragging) return move(e);
    const dy = e.clientY - d.startY;
    if (Math.abs(dy) < 8) return;
    const atTop = (scrollerRef.current?.scrollTop ?? 0) <= 0;
    const expanded = panelRef.current === "expanded";
    const canDrag = (dy > 0 && atTop) || (dy < 0 && !expanded);
    if (!canDrag) {
      drag.current = null;
      return;
    }
    d.dragging = true;
    d.startY = e.clientY;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    d.v = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    setDragging(true);
    setSheetDragging(true);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") setPanel(panel === "collapsed" ? "half" : "expanded");
    if (e.key === "ArrowDown") setPanel(panel === "expanded" ? "half" : "collapsed");
  };

  const scrollable = panel === "expanded" && !dragging;

  return (
    <section
      ref={sheetRef}
      aria-label={t("menu")}
      className="fixed inset-x-0 z-20 flex flex-col overflow-hidden rounded-t-[28px] bg-surface-container-low shadow-elev3"
      style={{ bottom: bottomOffset, height: slot, touchAction: "none" }}
      onClickCapture={(e) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("sheetHeight")}
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={DETENT_VALUE[panel]}
        onKeyDown={onKey}
        onPointerDown={onHandleDown}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        className="flex h-12 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      >
        <span className="h-1 w-8 rounded-full bg-outline" />
      </div>
      <div
        ref={scrollerRef}
        inert={panel === "collapsed"}
        onPointerDown={onBodyDown}
        onPointerMove={onBodyMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        className="scroll-thin min-h-0 flex-1 overscroll-contain pb-4"
        style={{ overflowY: scrollable ? "auto" : "hidden", touchAction: scrollable ? "pan-y" : "none" }}
      >
        {children}
      </div>
    </section>
  );
}

/* ---------- search (phones): grows down from the top, stops above the keyboard ---------- */

function SearchOverlay({ children, desktop }: { children: ReactNode; desktop: boolean }) {
  const t = useT();
  const box = useVisualViewport();
  // The nav stays in view only while the visible area still reaches it. A keyboard covers it.
  const reserveNav = !desktop && box.top + box.height > box.inner - NAV_H;
  const cut = reserveNav ? NAV_H : 0;
  return (
    <section
      aria-label={t("search")}
      className="search-in fixed z-20 flex flex-col overflow-hidden bg-surface-container-low"
      style={{
        top: box.top,
        left: desktop ? "5rem" : 0,
        right: 0,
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
  const sheetDragging = useStore((s) => s.sheetDragging);
  // sheetPad already includes the nav and the gesture inset.
  const bottom = `calc(${sheetPad}px + 16px)`;
  return (
    <div
      className={cx("absolute right-3 z-10 flex flex-col items-end gap-3", desktop && "top-4")}
      style={desktop ? undefined : { bottom, transition: sheetDragging ? "none" : "bottom 0.28s cubic-bezier(0.2, 0, 0, 1)" }}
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

function useShortcuts(desktop: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const focus = useFocus();
  const startFollow = useStore((s) => s.startFollow);
  const handler = useCallback(
    (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
      if (e.key === "Escape") {
        if (typing) {
          el.blur();
          return;
        }
        const { panel, setPanel } = useStore.getState();
        if (desktop) {
          if (panel !== "collapsed") {
            setPanel("collapsed");
            return;
          }
        } else if (panel === "expanded") {
          setPanel("half");
          return;
        } else if (panel === "half") {
          setPanel("collapsed");
          return;
        }
        if (pathname !== "/") navigate("/");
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
    [desktop, navigate, pathname, focus.vehicleId, startFollow],
  );
  useEffect(() => {
    addEventListener("keydown", handler);
    return () => removeEventListener("keydown", handler);
  }, [handler]);
}

/* ---------- shell ---------- */

export function Shell() {
  const t = useT();
  const desktop = useMediaQuery("(min-width: 840px)");
  const setTopPad = useStore((s) => s.setTopPad);
  const setSheetPad = useStore((s) => s.setSheetPad);
  const setPanel = useStore((s) => s.setPanel);
  const panel = useStore((s) => s.panel);
  const topRef = useCover<HTMLDivElement>("top", setTopPad, desktop);
  const { pathname } = useLocation();
  const safeBottom = useInset("--safe-bottom");
  useShortcuts(desktop);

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
  // Changing tab closes an ungrouped station. It does not reopen a panel the user closed.
  const setOpenStation = useStore((s) => s.setOpenStation);
  useEffect(() => {
    setOpenStation(null);
    if (!pathname.startsWith("/vehicle/")) setMenuHidden(false);
  }, [pathname, setOpenStation, setMenuHidden]);
  // A different vehicle ends follow-hide. The panel detent is left as the user set it.
  useEffect(() => {
    setMenuHidden(false);
    setTrip(null);
  }, [focus.vehicleId, setMenuHidden, setTrip]);
  // A line drops the phone sheet so the route is visible. Stop, vehicle, and settings open at full height.
  useEffect(() => {
    if (!desktop && pathname.startsWith("/line/")) {
      setPanel("collapsed");
      return;
    }
    if (DETAIL.test(pathname)) setPanel("expanded");
  }, [pathname, desktop, setPanel]);
  // Android back reopens the vehicle menu while it is hidden. The stop picker registers later and wins.
  useBackHandler(() => {
    if (!menuHidden) return false;
    showVehicleMenu();
    return true;
  });

  const isSearch = pathname === "/search";
  const sheetHidden = desktop || menuHidden || isSearch;
  useLayoutEffect(() => {
    if (!sheetHidden) return;
    setSheetPad(desktop ? 0 : Math.round(NAV_H + safeBottom));
  }, [sheetHidden, desktop, safeBottom, setSheetPad]);

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-surface">
      {desktop && <NavRail />}
      {desktop && !menuHidden && !isSearch && panel !== "collapsed" && (
        <div className="flex h-full min-h-0 w-[min(412px,calc(100%-5rem))] min-w-0 shrink flex-col py-3 pr-3">
          <aside className="relative z-20 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-3xl bg-surface-container-low shadow-elev1">
            <IconButton icon="close" label={t("close")} onClick={() => setPanel("collapsed")} className="absolute top-1 right-1 z-10" />
            <div key={pathname} className="fade-in scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto [&_header]:pr-12">
              <Content />
            </div>
          </aside>
        </div>
      )}
      <main className="relative min-w-0 flex-1">
        <MapView />
        <div
          ref={topRef}
          className={cx(
            "pointer-events-none absolute z-10 flex flex-col gap-2",
            desktop ? "top-4 right-20 left-4" : "inset-x-0 top-0 px-3 pt-[calc(var(--safe-top)+12px)]",
          )}
        >
          <div className="pointer-events-auto">{focus.vehicleId ? <TripBar /> : <SearchPill />}</div>
          {!focus.vehicleId && (
            <div className="pointer-events-auto">
              <SelectedChips />
            </div>
          )}
          <div className={cx("pointer-events-auto flex flex-col", desktop && "items-center")}>
            <StatusBanner />
          </div>
        </div>
        <MapControls desktop={desktop} />
        <LoadingOverlay />
      </main>
      {isSearch && (
        <SearchOverlay desktop={desktop}>
          <div key={pathname} className="flex min-h-0 flex-1 flex-col">
            <Content />
          </div>
        </SearchOverlay>
      )}
      {!desktop && !isSearch && !menuHidden && (
        <BottomSheet>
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
