import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
// MapLibre finds its worker through import.meta.url, which bundlers break. Point it at a real asset.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useData } from "./data";
import { useT } from "./i18n";
import {
  EMPTY,
  drawBadge,
  drawnRoutes,
  routeFeatures,
  routeFramePoints,
  stationFeatures,
  stopFeatures,
  vehicleFramePoints,
  vehicleProps,
  visibleRouteSet,
  type VehicleProps,
} from "./map-data";
import { isGarageRoute, isUnknownRoute } from "./lib/format";
import { paths, useFocus } from "./routes";
import { requestLocation, useStore } from "./store";
import { buildScheme, type Role } from "./theme";

maplibregl.setWorkerUrl(workerUrl);

const IASI: [number, number] = [27.5873, 47.1585];
const STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron";
const STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const TWEEN_MS = 3000;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const FRAME_MS = 800;
const PAD_SETTLE_MS = 200;
/** Wait for the sheet or the desktop panel to finish moving before flying to GPS. */
const GPS_SETTLE_MS = 320;
const GPS_ZOOM = 15.5;
const FOLLOW_ZOOM = 16;
/** A drag in this window is the Follow tap (or the camera jump it starts), not a decision to look elsewhere. */
const FOLLOW_DRAG_GRACE_MS = 600;

/** Hidden while a station is expanded, so only its platforms and the user dot remain. */
const HIDE_FOR_STATION = [
  "routes-casing",
  "routes",
  "stn-mark",
  "stn-mark-one",
  "stops-all",
  "stops-multi",
  "stops-hot",
  "veh-halo",
  "veh-dot",
  "veh-badge",
];

/** Fit points into the padded viewport. One point just centers. Right margin clears the locate button. */
function framePoints(map: MlMap, points: [number, number][], maxZoom: number) {
  if (points.length === 0) return;
  if (points.length === 1) {
    map.flyTo({ center: points[0], zoom: Math.max(map.getZoom(), 15), essential: true });
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const p of points) bounds.extend(p);
  map.fitBounds(bounds, {
    padding: { top: 24, bottom: 24, left: 24, right: 72 },
    maxZoom,
    duration: FRAME_MS,
  });
}

/** Seed the map should paint with. A tracked line wins, then Material You, then the chosen seed. */
function mapSeed(): string {
  const s = useStore.getState();
  if (s.trackAccent) return s.trackAccent;
  return s.dynamicColor && s.systemAccent ? s.systemAccent : s.seed;
}

interface Anim {
  from: [number, number];
  to: [number, number];
  t0: number;
  props: VehicleProps;
}

function setData(map: MlMap, id: string, data: GeoJSON.FeatureCollection) {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
}

/**
 * City view fades badges in later. A filtered map (a line, a vehicle, presets) fades them in sooner.
 * `zoom` is only legal as the input of a top-level interpolate, so the vehicle's own opacity is a stop.
 */
function badgeFade(early: boolean): maplibregl.ExpressionSpecification {
  const [from, to] = early ? [12.2, 13] : [13.2, 14];
  return ["interpolate", ["linear"], ["zoom"], from, 0, to, ["get", "op"]];
}

function applyBadgeZoom(map: MlMap, early: boolean) {
  if (!map.getLayer("veh-badge")) return;
  const fade = badgeFade(early);
  map.setPaintProperty("veh-badge", "icon-opacity", fade);
  map.setPaintProperty("veh-badge", "text-opacity", fade);
  map.setLayerZoomRange("veh-badge", early ? 12.2 : 13.2, 24);
}

/** Add sources and layers. Runs on first load and again after every style swap. */
function setupLayers(map: MlMap, dark: boolean, primary: string, tertiary: string) {
  const casing = dark ? "#0b0f14" : "#ffffff";
  const empty = { type: "geojson" as const, data: EMPTY };
  for (const id of ["routes", "stops", "stations", "veh", "me", "pin"]) if (!map.getSource(id)) map.addSource(id, empty);

  const add = (layer: maplibregl.LayerSpecification) => {
    if (!map.getLayer(layer.id)) map.addLayer(layer);
  };
  const zoomR = (a: number, b: number): maplibregl.ExpressionSpecification => [
    "interpolate",
    ["linear"],
    ["zoom"],
    11,
    a,
    16,
    b,
  ];

  add({
    id: "routes-casing",
    type: "line",
    source: "routes",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": casing, "line-width": zoomR(5, 10), "line-opacity": 0.9 },
  });
  add({
    id: "routes",
    type: "line",
    source: "routes",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["get", "color"], "line-width": zoomR(3, 6) },
  });
  if (!map.hasImage("stn-sq")) {
    const size = 12;
    const data = new Uint8Array(size * size * 4);
    data.fill(255);
    map.addImage("stn-sq", { width: size, height: size, data }, { sdf: true, pixelRatio: 2 });
  }
  const gray = dark ? "#9aa4ae" : "#5f6368";
  // A 12px image at pixelRatio 2 is 6px. icon-size keeps it a few pixels across.
  const square = (
    id: string,
    source: string,
    minzoom: number,
    maxzoom: number,
    filter: maplibregl.FilterSpecification,
  ): maplibregl.LayerSpecification => ({
    id,
    type: "symbol",
    source,
    minzoom,
    maxzoom,
    filter,
    layout: {
      "icon-image": "stn-sq",
      "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.85, 17, 1.25],
      "icon-overlap": "always",
      "icon-ignore-placement": true,
    },
    paint: { "icon-color": gray, "icon-opacity": 0.5 },
  });
  // One square per station at city zoom. Platforms take over at the zoom they used to appear.
  add(square("stn-mark", "stations", 12, 16, [">", ["get", "n"], 1]));
  add(square("stn-mark-one", "stations", 12, 15, ["==", ["get", "n"], 1]));
  add(square("stops-all", "stops", 15, 24, ["==", ["get", "cn"], 1]));
  add(square("stops-multi", "stops", 16, 24, [">", ["get", "cn"], 1]));
  add({
    id: "stops-open",
    type: "circle",
    source: "stops",
    filter: ["==", ["get", "st"], ""],
    paint: {
      "circle-radius": 8,
      "circle-color": dark ? "#2b3138" : "#ffffff",
      "circle-stroke-color": primary,
      "circle-stroke-width": 3,
    },
  });
  add({
    id: "stops-hot",
    type: "circle",
    source: "stops",
    minzoom: 12,
    filter: ["==", ["get", "hot"], 1],
    paint: {
      "circle-radius": zoomR(3.5, 6),
      "circle-color": dark ? "#2b3138" : "#ffffff",
      "circle-stroke-color": primary,
      "circle-stroke-width": 2,
    },
  });
  add({
    id: "stop-sel",
    type: "circle",
    source: "stops",
    filter: ["==", ["get", "id"], ""],
    paint: {
      "circle-radius": 11,
      "circle-color": primary,
      "circle-opacity": 0.28,
      "circle-stroke-color": primary,
      "circle-stroke-width": 3,
    },
  });
  add({
    id: "stop-trip-from",
    type: "circle",
    source: "stops",
    filter: ["==", ["get", "id"], ""],
    paint: {
      "circle-radius": 9,
      "circle-color": primary,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 3,
    },
  });
  add({
    id: "stop-trip-to",
    type: "circle",
    source: "stops",
    filter: ["==", ["get", "id"], ""],
    paint: {
      "circle-radius": 9,
      "circle-color": tertiary,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 3,
    },
  });
  add({
    id: "veh-halo",
    type: "circle",
    source: "veh",
    filter: ["==", ["get", "sel"], 1],
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 12, 16, 22],
      "circle-color": primary,
      "circle-opacity": 0.28,
      "circle-stroke-color": primary,
      "circle-stroke-width": 2,
    },
  });
  add({
    id: "veh-dot",
    type: "circle",
    source: "veh",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 13, 4.5, 17, 7],
      "circle-color": ["get", "color"],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.5,
      "circle-opacity": ["get", "op"],
      "circle-stroke-opacity": ["get", "op"],
    },
  });
  add({
    id: "veh-badge",
    type: "symbol",
    source: "veh",
    minzoom: 13.2,
    layout: {
      "icon-image": ["get", "badge"],
      "icon-rotate": ["get", "hdg"],
      "icon-rotation-alignment": "map",
      "icon-overlap": "never",
      "icon-optional": false,
      "icon-ignore-placement": false,
      "icon-padding": 0,
      "text-field": ["get", "n"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 12,
      "text-anchor": "center",
      "text-overlap": "never",
      "text-optional": false,
      "text-ignore-placement": false,
      "text-padding": 0,
      "symbol-sort-key": ["get", "rank"],
      "symbol-z-order": "auto",
    },
    paint: {
      "icon-opacity": badgeFade(false),
      "text-color": ["get", "tc"],
      "text-opacity": badgeFade(false),
    },
  });
  add({
    id: "pin-dot",
    type: "circle",
    source: "pin",
    paint: {
      "circle-radius": 8,
      "circle-color": tertiary,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 3,
    },
  });
  add({
    id: "me-dot",
    type: "circle",
    source: "me",
    paint: {
      "circle-radius": 8,
      "circle-color": "#1a73e8",
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 3,
    },
  });
}

/** Paint water, land, and the accent rings from the scheme. CSS variables update too late to read here. */
function applyMapTheme(map: MlMap, dark: boolean, seed: string) {
  const scheme: Record<Role, string> = buildScheme(seed, dark);
  const set = (layer: string, prop: string, value: string | number) => {
    try {
      if (map.getLayer(layer)) map.setPaintProperty(layer, prop as never, value as never);
    } catch {
      /* style variant without this layer */
    }
  };
  set("water", "fill-color", scheme.primaryContainer);
  set("water", "fill-opacity", dark ? 0.35 : 0.55);
  set("background", "background-color", scheme.surfaceContainerLow);
  set("stops-hot", "circle-stroke-color", scheme.primary);
  set("stops-open", "circle-stroke-color", scheme.primary);
  const stationGray = dark ? "#9aa4ae" : "#5f6368";
  for (const id of ["stn-mark", "stn-mark-one", "stops-all", "stops-multi"]) {
    set(id, "icon-color", stationGray);
    set(id, "icon-opacity", 0.5);
  }
  set("stop-sel", "circle-color", scheme.primary);
  set("stop-sel", "circle-stroke-color", scheme.primary);
  set("stop-trip-from", "circle-color", scheme.primary);
  set("stop-trip-from", "circle-stroke-color", scheme.surface);
  set("stop-trip-to", "circle-color", scheme.tertiary);
  set("stop-trip-to", "circle-stroke-color", scheme.surface);
  set("veh-halo", "circle-color", scheme.primary);
  set("veh-halo", "circle-stroke-color", scheme.primary);
}

export function MapView() {
  const t = useT();
  const navigate = useNavigate();
  const focus = useFocus();
  const { bundle, index, snapshot } = useData();
  const selected = useStore((s) => s.selected);
  const dark = useStore((s) => s.dark);
  const seed = useStore((s) => s.seed);
  const dynamicColor = useStore((s) => s.dynamicColor);
  const systemAccent = useStore((s) => s.systemAccent);
  const trackAccent = useStore((s) => s.trackAccent);
  const accent = trackAccent ?? (dynamicColor && systemAccent ? systemAccent : seed);
  const showGarage = useStore((s) => s.showGarage);
  const showUnknown = useStore((s) => s.showUnknown);
  const follow = useStore((s) => s.follow);
  const setFollow = useStore((s) => s.setFollow);
  const trip = useStore((s) => s.trip);
  const destination = useStore((s) => s.destination);
  const openStation = useStore((s) => s.openStation);
  const panel = useStore((s) => s.panel);
  const autoPan = useStore((s) => s.autoPan);
  const { pathname } = useLocation();
  const menusClosed = panel === "collapsed" && pathname !== "/search";
  const me = useStore((s) => s.me);
  const locating = useStore((s) => s.locating);
  const locError = useStore((s) => s.locError);
  const sheetPad = useStore((s) => s.sheetPad);
  const topPad = useStore((s) => s.topPad);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const anim = useRef(new Map<string, Anim>());
  const raf = useRef(0);
  const followRef = useRef<string | null>(null);
  const followSince = useRef(0);
  /** The initial Follow fly owns the camera until it finishes, so per-frame jumpTo does not cancel it. */
  const followFlying = useRef(false);
  const followFlyToken = useRef(0);
  const followFramed = useRef<string | null>(null);
  const followPad = useRef<string | null>(null);
  const initialDark = useRef(dark);
  const currentStyleDark = useRef(dark);
  const framedTarget = useRef<string | null>(null);
  const framedKey = useRef<string | null>(null);
  const framedTrip = useRef<string | null>(null);
  const framedStation = useRef<string | null>(null);
  const userMoved = useRef(false);
  const reasonRef = useRef<string | null>(null);
  const frameNow = useRef<() => void>(() => {});
  if (follow !== followRef.current) {
    followRef.current = follow;
    if (follow) {
      followSince.current = performance.now();
      // Follow is an explicit request to look at the vehicle, even after a drag.
      userMoved.current = false;
      if (useStore.getState().autoPan) followFlying.current = true;
    } else {
      followFlying.current = false;
      followFramed.current = null;
      followPad.current = null;
    }
  }

  const vehicle = useMemo(
    () => (focus.vehicleId ? snapshot?.vehicles.find((v) => v.id === focus.vehicleId) : undefined),
    [focus.vehicleId, snapshot],
  );
  const tripId = trip?.vehicleId ?? null;
  const tripVehicle = useMemo(
    () => (tripId ? snapshot?.vehicles.find((v) => v.id === tripId) : undefined),
    [tripId, snapshot],
  );
  const tripVehicleRef = useRef(tripVehicle);
  tripVehicleRef.current = tripVehicle;
  // The trip owns the camera until the rider opens a stop, a line, or a different vehicle.
  const lookingAtTrip = !!tripId && !focus.stopId && !focus.lineId && (!focus.vehicleId || focus.vehicleId === tripId);
  // Camera follow yields while the rider is looking at a stop, a line, or a different vehicle.
  const followCam = !!follow && !focus.stopId && !focus.lineId && (!focus.vehicleId || focus.vehicleId === follow);
  const followCamRef = useRef(false);
  followCamRef.current = followCam;

  // A new thing to look at, or collapsing the sheet with nothing selected, may move the camera again.
  const frameReason = !autoPan
    ? "off"
    : focus.stopId
      ? `s:${focus.stopId}`
      : focus.lineId
        ? `l:${focus.lineId}`
        : lookingAtTrip
          ? `trip:${tripId}:${trip?.from ?? ""}:${trip?.to ?? ""}:${me ? 1 : 0}:${tripVehicle ? 1 : 0}`
          : focus.vehicleId
            ? `v:${focus.vehicleId}`
            : openStation
            ? `st:${openStation}`
            : menusClosed
              ? "gps"
              : "none";
  if (reasonRef.current !== frameReason) {
    reasonRef.current = frameReason;
    userMoved.current = false;
  }

  /* ---- create the map once ---- */
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: initialDark.current ? STYLE_DARK : STYLE_LIGHT,
      center: IASI,
      zoom: 12.6,
      minZoom: 9,
      maxZoom: 19,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __ecartMap?: MlMap }).__ecartMap = map;
    map.on("error", (e) => console.warn("map error", e.error?.message ?? e));

    const onStyle = () => {
      const seed = mapSeed();
      const scheme = buildScheme(seed, currentStyleDark.current);
      setupLayers(map, currentStyleDark.current, scheme.primary, scheme.tertiary);
      applyMapTheme(map, currentStyleDark.current, seed);
      setStyleVersion((v) => v + 1);
    };
    map.on("style.load", onStyle);

    map.on("click", (e) => {
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - 10, e.point.y - 10],
        [e.point.x + 10, e.point.y + 10],
      ];
      const veh = map.queryRenderedFeatures(box, { layers: ["veh-badge", "veh-dot"] })[0];
      if (veh) return void navigate(paths.vehicle(String(veh.properties.id)));
      const stop = map.queryRenderedFeatures(box, { layers: ["stops-open", "stops-hot", "stops-all", "stops-multi"] })[0];
      if (stop) return void navigate(paths.stop(String(stop.properties.id)));
      const mark = map.queryRenderedFeatures(box, { layers: ["stn-mark", "stn-mark-one"] })[0];
      if (mark) {
        const sid = String(mark.properties.sid ?? "");
        if (sid) return void navigate(paths.stop(sid));
        useStore.getState().setOpenStation(String(mark.properties.id));
      }
      // A tap on empty map shrinks the phone sheet. Stop and vehicle hits returned above.
      const { panel, setPanel } = useStore.getState();
      if (panel === "big" && !matchMedia("(min-width: 840px)").matches) setPanel("small");
    });
    map.on("mousemove", (e) => {
      const hit =
        map.queryRenderedFeatures(e.point, {
          layers: ["veh-badge", "veh-dot", "stops-open", "stops-hot", "stops-all", "stops-multi", "stn-mark", "stn-mark-one"],
        }).length > 0;
      map.getCanvas().style.cursor = hit ? "pointer" : "";
    });
    // A manual drag means the user wants to look elsewhere. The drag that arrives with the Follow tap does not.
    map.on("dragstart", () => {
      if (followRef.current && performance.now() - followSince.current < FOLLOW_DRAG_GRACE_MS) return;
      userMoved.current = true;
      if (followRef.current) setFollow(null);
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current!);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- theme: swap basemap, re-tint on accent changes ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    if (currentStyleDark.current !== dark) {
      currentStyleDark.current = dark;
      map.setStyle(dark ? STYLE_DARK : STYLE_LIGHT);
    } else {
      applyMapTheme(map, dark, accent);
    }
  }, [dark, accent, styleVersion]);

  /* ---- padding so framing accounts for the bottom sheet ---- */
  useEffect(() => {
    mapRef.current?.setPadding({ top: topPad, left: 0, right: 0, bottom: sheetPad });
  }, [sheetPad, topPad]);

  /* ---- route lines and stops ---- */
  const vehicleRoute = vehicle?.r;
  const tripRoute = tripVehicle?.r;
  const drawn = useMemo(() => {
    if (lookingAtTrip) return new Set(tripRoute ? [tripRoute] : []);
    return drawnRoutes(selected, focus.lineId, vehicleRoute);
  }, [lookingAtTrip, tripRoute, selected, focus.lineId, vehicleRoute]);
  const focusPattern = vehicle && bundle && vehicle.p >= 0 ? bundle.patterns[vehicle.p] : undefined;
  const tripPattern = tripVehicle && bundle && tripVehicle.p >= 0 ? bundle.patterns[tripVehicle.p] : undefined;
  const vehiclePattern = lookingAtTrip ? tripPattern : focusPattern;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !bundle || !index || styleVersion === 0) return;
    setData(map, "routes", routeFeatures(bundle, index, drawn, vehiclePattern));
    setData(map, "stops", stopFeatures(index, drawn, vehiclePattern));
    setData(map, "stations", stationFeatures(index));
  }, [bundle, index, drawn, vehiclePattern, styleVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0 || !map.getLayer("stops-open")) return;
    map.setFilter("stops-open", ["==", ["get", "st"], openStation ?? ""]);
    const vis = openStation ? "none" : "visible";
    for (const id of HIDE_FOR_STATION) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis);
    }
  }, [openStation, styleVersion]);

  /* ---- camera: fit the expanded station's platforms into the free map area ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !index || styleVersion === 0) return;
    if (!autoPan || userMoved.current) {
      if (!autoPan) framedStation.current = null;
      return;
    }
    if (!openStation) {
      framedStation.current = null;
      return;
    }
    const st = index.stationsById.get(openStation);
    if (!st) return;
    const pts: [number, number][] = [];
    for (const sid of st.stops) {
      const s = index.stopsById.get(sid);
      if (s) pts.push([s.lon, s.lat]);
    }
    if (pts.length === 0) return;
    const key = `${openStation}:${Math.round(topPad)}:${Math.round(sheetPad)}`;
    if (framedStation.current === key) return;
    const first = !framedStation.current?.startsWith(`${openStation}:`);
    const apply = () => {
      if (userMoved.current) return;
      framePoints(map, pts, 17);
      framedStation.current = key;
    };
    if (first) {
      apply();
      return;
    }
    const timer = window.setTimeout(apply, PAD_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [openStation, index, styleVersion, topPad, sheetPad, autoPan]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0 || !map.getLayer("stop-sel")) return;
    map.setFilter("stop-sel", ["==", ["get", "id"], focus.stopId ?? ""]);
  }, [focus.stopId, styleVersion]);

  const tripFrom = trip?.from ?? "";
  const tripTo = trip?.to ?? "";
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    if (map.getLayer("stop-trip-from")) map.setFilter("stop-trip-from", ["==", ["get", "id"], tripFrom]);
    if (map.getLayer("stop-trip-to")) map.setFilter("stop-trip-to", ["==", ["get", "id"], tripTo]);
  }, [tripFrom, tripTo, styleVersion]);

  /* ---- vehicles with smooth movement ---- */
  const ensureBadge = (map: MlMap, p: VehicleProps) => {
    if (!map.hasImage(p.badge)) map.addImage(p.badge, drawBadge(p.color), { pixelRatio: 2 });
  };

  const renderFrame = (now: number) => {
    const map = mapRef.current;
    if (!map || !map.getSource("veh")) return false;
    const features: GeoJSON.Feature[] = [];
    let moving = false;
    for (const a of anim.current.values()) {
      const k = reducedMotion() ? 1 : Math.min(1, (now - a.t0) / TWEEN_MS);
      const e = 1 - (1 - k) ** 2;
      if (k < 1) moving = true;
      features.push({
        type: "Feature",
        properties: a.props,
        geometry: {
          type: "Point",
          coordinates: [a.from[0] + (a.to[0] - a.from[0]) * e, a.from[1] + (a.to[1] - a.from[1]) * e],
        },
      });
    }
    setData(map, "veh", { type: "FeatureCollection", features });
    const fid = followRef.current;
    if (fid && followCamRef.current && !followFlying.current) {
      const f = features.find((x) => x.properties?.id === fid);
      if (f) map.jumpTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number] });
    }
    return moving;
  };

  const startLoop = () => {
    cancelAnimationFrame(raf.current);
    let last = 0;
    const loop = (ts: number) => {
      if (ts - last >= 33) {
        last = ts;
        if (!renderFrame(performance.now())) return;
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !index || styleVersion === 0) return;
    const visible = lookingAtTrip ? new Set(tripRoute ? [tripRoute] : []) : visibleRouteSet(selected, focus.lineId, vehicleRoute);
    applyBadgeZoom(map, visible !== null);
    const now = performance.now();
    const wall = Date.now();
    const next = new Map<string, Anim>();
    for (const v of snapshot?.vehicles ?? []) {
      if (lookingAtTrip && v.id !== tripId) continue;
      if (visible && !visible.has(v.r) && v.id !== focus.vehicleId && v.id !== follow) continue;
      const short = index.routesById.get(v.r)?.short;
      const garage = isGarageRoute(v.r, short);
      const unknown = isUnknownRoute(v.r, short);
      // Garage and unknown assignments stay off the map unless their setting is on. The open vehicle still draws.
      if (garage && !showGarage && v.id !== focus.vehicleId && v.id !== follow) continue;
      if (unknown && !showUnknown && v.id !== focus.vehicleId && v.id !== follow) continue;
      const highlighted = focus.vehicleId ?? (lookingAtTrip ? tripId || undefined : undefined) ?? follow ?? undefined;
      const props = vehicleProps(v, index, wall, highlighted);
      ensureBadge(map, props);
      const to: [number, number] = [v.lon, v.lat];
      const prev = anim.current.get(v.id);
      let from = to;
      if (prev) {
        const k = reducedMotion() ? 1 : Math.min(1, (now - prev.t0) / TWEEN_MS);
        const e = 1 - (1 - k) ** 2;
        from = [prev.from[0] + (prev.to[0] - prev.from[0]) * e, prev.from[1] + (prev.to[1] - prev.from[1]) * e];
      }
      const unchanged = prev && prev.to[0] === to[0] && prev.to[1] === to[1];
      next.set(v.id, { from: unchanged ? prev.from : from, to, t0: unchanged ? prev.t0 : now, props });
    }
    anim.current = next;
    if (renderFrame(now)) startLoop();
    // renderFrame/startLoop only touch refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, index, selected, focus.vehicleId, focus.lineId, vehicle, follow, showGarage, showUnknown, styleVersion, lookingAtTrip, tripId, tripRoute]);

  /* ---- user location ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    setData(map, "me", {
      type: "FeatureCollection",
      features: me ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [me.lon, me.lat] } }] : [],
    });
  }, [me, styleVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    setData(map, "pin", {
      type: "FeatureCollection",
      features: destination
        ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [destination.lon, destination.lat] } }]
        : [],
    });
  }, [destination, styleVersion]);

  /* ---- camera: fly to a followed vehicle, then let jumpTo keep it centered ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!autoPan || !followCam) {
      followFlying.current = false;
      return;
    }
    if (!map || styleVersion === 0) return;
    if (userMoved.current) {
      followFlying.current = false;
      return;
    }
    const v = snapshot?.vehicles.find((x) => x.id === follow);
    if (!v) return;
    const first = followFramed.current !== follow;
    const key = `${Math.round(topPad)}:${Math.round(sheetPad)}`;
    if (!first && followPad.current === key) return;

    const timer = window.setTimeout(() => {
      if (followRef.current !== follow) return;
      if (userMoved.current) {
        followFlying.current = false;
        return;
      }
      const a = anim.current.get(follow);
      let center: [number, number] = [v.lon, v.lat];
      if (a) {
        const k = reducedMotion() ? 1 : Math.min(1, (performance.now() - a.t0) / TWEEN_MS);
        const e = 1 - (1 - k) ** 2;
        center = [a.from[0] + (a.to[0] - a.from[0]) * e, a.from[1] + (a.to[1] - a.from[1]) * e];
      }
      if (first) {
        const token = ++followFlyToken.current;
        followFlying.current = true;
        const done = () => {
          if (followFlyToken.current === token) followFlying.current = false;
        };
        map.once("moveend", done);
        map.flyTo({ center, zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), essential: true });
        requestAnimationFrame(() => {
          if (!map.isMoving()) done();
        });
        followFramed.current = follow;
      } else {
        // Padding changed. Recenter without the zoom a fresh fit would apply.
        map.jumpTo({ center });
      }
      followPad.current = key;
    }, PAD_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [follow, followCam, snapshot, topPad, sheetPad, autoPan, styleVersion]);

  /* ---- camera: fit the rider, the bus, and the two stops. Not on every position tick. ---- */
  const tripPointKey = lookingAtTrip
    ? `${tripId}:${trip?.from ?? ""}:${trip?.to ?? ""}:${me ? 1 : 0}:${tripVehicle ? 1 : 0}:${Math.round(topPad)}:${Math.round(sheetPad)}`
    : "";
  useEffect(() => {
    if (!lookingAtTrip) {
      framedTrip.current = null;
      return;
    }
    if (followCam) return;
    const map = mapRef.current;
    if (!map || !index || styleVersion === 0 || !autoPan || userMoved.current) return;
    if (!tripPointKey || framedTrip.current === tripPointKey) return;
    const fromId = trip?.from ?? null;
    const toId = trip?.to ?? null;
    const timer = window.setTimeout(() => {
      if (userMoved.current) return;
      const m = mapRef.current;
      if (!m) return;
      const pts: [number, number][] = [];
      const pos = useStore.getState().me;
      if (pos) pts.push([pos.lon, pos.lat]);
      const bus = tripVehicleRef.current;
      if (bus) pts.push([bus.lon, bus.lat]);
      for (const id of [fromId, toId]) {
        if (!id) continue;
        const stop = index.stopsById.get(id);
        if (stop) pts.push([stop.lon, stop.lat]);
      }
      if (pts.length === 0) return;
      framePoints(m, pts, 16);
      framedTrip.current = tripPointKey;
    }, PAD_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [lookingAtTrip, followCam, tripPointKey, autoPan, styleVersion, index, trip?.from, trip?.to]);

  /* ---- camera: frame the URL target, or GPS when the sheet is closed and nothing is selected ---- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !bundle || !index || styleVersion === 0 || !autoPan || userMoved.current) return;
    // Follow flies once, then jumpTo tracks. The trip fit owns the camera while it is what you're looking at.
    if (followCam || lookingAtTrip) return;

    const vehicles = snapshot?.vehicles ?? [];
    const target = focus.stopId ? `s:${focus.stopId}` : focus.lineId ? `l:${focus.lineId}` : focus.vehicleId ? `v:${focus.vehicleId}` : null;
    if (!target) {
      // An open station is framed on its own. GPS is only the idle map.
      if (openStation || !menusClosed) {
        framedTarget.current = null;
        framedKey.current = null;
        return;
      }
      if (!me) {
        if (!locating && !locError) requestLocation();
        return;
      }
      const key = `gps:${Math.round(topPad)}:${Math.round(sheetPad)}`;
      if (framedTarget.current === "gps" && framedKey.current === key) return;
      const timer = window.setTimeout(() => {
        if (userMoved.current) return;
        const pos = useStore.getState().me;
        if (!pos) return;
        map.resize();
        map.flyTo({ center: [pos.lon, pos.lat], zoom: GPS_ZOOM, essential: true });
        framedTarget.current = "gps";
        framedKey.current = key;
      }, GPS_SETTLE_MS);
      return () => window.clearTimeout(timer);
    }

    const lineCount = focus.lineId ? vehicles.filter((v) => v.r === focus.lineId).length : 0;
    const key = `${Math.round(topPad)}:${Math.round(sheetPad)}:${lineCount}`;
    const apply = () => {
      if (userMoved.current) return false;
      if (focus.stopId) {
        const s = index.stopsById.get(focus.stopId);
        if (!s) return false;
        map.flyTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 15.5), essential: true });
        return true;
      }
      if (focus.lineId) {
        const pts = routeFramePoints(bundle, index, focus.lineId, vehicles);
        if (pts.length === 0) return false;
        framePoints(map, pts, 16);
        return true;
      }
      if (!vehicle) return false;
      const pattern = vehicle.p >= 0 ? bundle.patterns[vehicle.p] : undefined;
      framePoints(map, vehicleFramePoints(vehicle, pattern, index.stopsById), 16.5);
      return true;
    };

    if (framedTarget.current !== target) {
      if (!apply()) return;
      framedTarget.current = target;
      framedKey.current = key;
      return;
    }
    if (framedKey.current === key) return;
    const timer = window.setTimeout(() => {
      if (userMoved.current || !apply()) return;
      framedKey.current = key;
    }, PAD_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [focus.stopId, focus.lineId, focus.vehicleId, vehicle, follow, followCam, lookingAtTrip, bundle, index, snapshot, styleVersion, topPad, sheetPad, autoPan, menusClosed, openStation, me, locating, locError]);

  /* ---- manual recenter: same subject the camera would frame, after a drag ---- */
  frameNow.current = () => {
    const map = mapRef.current;
    if (!map) return;
    userMoved.current = false;
    const vehicles = snapshot?.vehicles ?? [];
    const flyFollow = (id: string) => {
      const v = vehicles.find((x) => x.id === id);
      if (!v) return false;
      const a = anim.current.get(id);
      let center: [number, number] = [v.lon, v.lat];
      if (a) {
        const k = reducedMotion() ? 1 : Math.min(1, (performance.now() - a.t0) / TWEEN_MS);
        const e = 1 - (1 - k) ** 2;
        center = [a.from[0] + (a.to[0] - a.from[0]) * e, a.from[1] + (a.to[1] - a.from[1]) * e];
      }
      const token = ++followFlyToken.current;
      followFlying.current = true;
      const done = () => {
        if (followFlyToken.current === token) followFlying.current = false;
      };
      map.once("moveend", done);
      map.flyTo({ center, zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), essential: true });
      requestAnimationFrame(() => {
        if (!map.isMoving()) done();
      });
      followFramed.current = id;
      followPad.current = `${Math.round(topPad)}:${Math.round(sheetPad)}`;
      return true;
    };
    const frameTrip = () => {
      if (!trip || !index) return false;
      const pts: [number, number][] = [];
      const pos = useStore.getState().me;
      if (pos) pts.push([pos.lon, pos.lat]);
      const bus = tripVehicleRef.current;
      if (bus) pts.push([bus.lon, bus.lat]);
      for (const id of [trip.from, trip.to]) {
        if (!id) continue;
        const stop = index.stopsById.get(id);
        if (stop) pts.push([stop.lon, stop.lat]);
      }
      if (pts.length === 0) return false;
      framePoints(map, pts, 16);
      framedTrip.current = tripPointKey;
      return true;
    };
    if (follow && followCam && flyFollow(follow)) return;
    if (lookingAtTrip && frameTrip()) return;
    if (focus.lineId && bundle && index) {
      const pts = routeFramePoints(bundle, index, focus.lineId, vehicles);
      if (pts.length > 0) {
        framePoints(map, pts, 16);
        return;
      }
    }
    if (focus.vehicleId && index) {
      const v = vehicles.find((x) => x.id === focus.vehicleId);
      if (v) {
        const pattern = v.p >= 0 && bundle ? bundle.patterns[v.p] : undefined;
        framePoints(map, vehicleFramePoints(v, pattern, index.stopsById), 16.5);
        return;
      }
    }
    if (follow && flyFollow(follow)) return;
    if (trip && frameTrip()) return;
    if (bundle && index && selected.length > 0) {
      const pts: [number, number][] = [];
      for (const id of selected) pts.push(...routeFramePoints(bundle, index, id, vehicles));
      if (pts.length > 0) framePoints(map, pts, 16);
    }
  };

  /* ---- external camera requests (locate button, fit route) ---- */
  useEffect(() => {
    const onFly = (e: Event) => {
      const d = (e as CustomEvent<{ lat: number; lon: number; zoom?: number }>).detail;
      mapRef.current?.flyTo({ center: [d.lon, d.lat], zoom: d.zoom ?? 15, essential: true });
    };
    const onZoom = (e: Event) => {
      const d = (e as CustomEvent<number>).detail;
      if (d > 0) mapRef.current?.zoomIn();
      else mapRef.current?.zoomOut();
    };
    const onFrame = () => frameNow.current();
    addEventListener("ecart:fly", onFly);
    addEventListener("ecart:zoom", onZoom);
    addEventListener("ecart:frame", onFrame);
    return () => {
      removeEventListener("ecart:fly", onFly);
      removeEventListener("ecart:zoom", onZoom);
      removeEventListener("ecart:frame", onFrame);
    };
  }, []);

  // MapLibre's stylesheet forces `position: relative` on its container, so size it through a wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} role="application" aria-label={t("map")} className="h-full w-full" />
    </div>
  );
}

export function flyTo(lat: number, lon: number, zoom?: number) {
  dispatchEvent(new CustomEvent("ecart:fly", { detail: { lat, lon, zoom } }));
}

export function zoomMap(dir: 1 | -1) {
  dispatchEvent(new CustomEvent("ecart:zoom", { detail: dir }));
}

/** Refit the route, trip, or vehicle the camera would frame on its own. */
export function frameMap() {
  dispatchEvent(new CustomEvent("ecart:frame"));
}
