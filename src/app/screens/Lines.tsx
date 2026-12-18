import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { RouteInfo } from "../../shared/types";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT, type Key } from "../i18n";
import { onColor, hexToCss, isGarageRoute, isUnknownRoute, routeKind, type RouteKind } from "../lib/format";
import { haptic } from "../native/haptics";
import { paths } from "../routes";
import { useStore } from "../store";
import { Button, PanelHeader, SectionTitle, cx, toast } from "../ui";
import { VehicleList } from "./Vehicles";

const KIND_LABEL: Record<RouteKind, Key> = { tram: "tram", trolleybus: "trolleybus", bus: "bus" };
const KIND_ORDER: RouteKind[] = ["tram", "trolleybus", "bus"];

/** Checkbox-like badge that toggles a line, with the line name opening its details. */
function LineRow({ route, count }: { route: RouteInfo; count: number }) {
  const t = useT();
  const navigate = useNavigate();
  const selected = useStore((s) => s.selected.includes(route.id));
  const toggle = useStore((s) => s.toggleRoute);
  const idle = count === 0;
  // Lines with nothing running are grayed out so the active ones stand out.
  const color = idle && !selected ? "var(--md-outline)" : hexToCss(route.color);
  return (
    <div className={cx("flex min-h-14 items-center gap-1 pl-3 pr-2", idle && "opacity-60")}>
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`${t("line")} ${route.short}`}
        onClick={() => toggle(route.id)}
        className="state relative grid h-12 w-16 shrink-0 place-items-center rounded-2xl"
      >
        <span
          className={cx(
            "grid h-9 min-w-12 place-items-center rounded-xl px-2 text-lg font-bold tabular-nums transition-colors",
            !selected && "border-2 bg-transparent",
          )}
          style={selected ? { background: color, color: onColor(route.color) } : { borderColor: color, color: "var(--md-on-surface)" }}
        >
          {selected ? (
            <span className="flex items-center gap-1">
              <Icon name="check" size={16} />
              {route.short}
            </span>
          ) : (
            route.short
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={() => navigate(paths.line(route.id))}
        className="state flex h-14 min-w-0 flex-1 items-center gap-2 rounded-2xl px-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base text-on-surface">{route.long || route.short}</span>
          <span className="block text-xs text-on-surface-variant">{t("inService", { n: count })}</span>
        </span>
        <Icon name="chevron" className="text-on-surface-variant" />
      </button>
    </div>
  );
}

function PresetBar() {
  const t = useT();
  const navigate = useNavigate();
  const { index } = useData();
  const selected = useStore((s) => s.selected);
  const presets = useStore((s) => s.presets);
  const setSelected = useStore((s) => s.setSelected);
  const savePreset = useStore((s) => s.savePreset);
  const deletePreset = useStore((s) => s.deletePreset);
  const restorePresets = useStore((s) => s.restorePresets);
  const clear = useStore((s) => s.clearSelected);
  const removePreset = (id: string) => {
    const prev = presets;
    haptic("light");
    deletePreset(id);
    toast(t("removed"), { label: t("undo"), onClick: () => restorePresets(prev) });
  };
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  const submit = () => {
    const label = name.trim() || selected.map((id) => index?.routesById.get(id)?.short ?? id).join(" + ");
    savePreset(label);
    setNaming(false);
    setName("");
  };

  if (!presets.length && !selected.length) return null;

  return (
    <div className="flex flex-col gap-3 px-4 pb-2">
      {presets.length > 0 && (
        <div>
          <p className="pb-1 text-sm font-medium text-primary">{t("presets")}</p>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <span key={p.id} className="inline-flex overflow-hidden rounded-lg border border-outline">
                <button
                  type="button"
                  className="state h-8 px-3 text-sm font-medium"
                  onClick={() => {
                    setSelected(p.routes);
                    navigate("/");
                  }}
                >
                  {p.name}
                </button>
                <button
                  type="button"
                  aria-label={t("deletePreset", { name: p.name })}
                  className="state grid h-8 w-8 place-items-center border-l border-outline text-on-surface-variant"
                  onClick={() => removePreset(p.id)}
                >
                  <Icon name="close" size={16} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      {selected.length > 0 && !naming && (
        <div className="flex flex-wrap gap-2">
          <Button variant="tonal" icon="bookmark" onClick={() => setNaming(true)}>
            {t("savePreset")}
          </Button>
          <Button variant="text" onClick={clear}>
            {t("clear")}
          </Button>
        </div>
      )}
      {naming && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            autoFocus
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("presetName")}
            className="h-12 min-w-0 flex-1 rounded-xl border border-outline bg-transparent px-4 outline-none focus:border-2 focus:border-primary"
          />
          <Button type="submit">{t("save")}</Button>
          <Button variant="text" onClick={() => setNaming(false)}>
            {t("cancel")}
          </Button>
        </form>
      )}
    </div>
  );
}

export function LinesScreen() {
  const t = useT();
  const { index, snapshot } = useData();
  const showIdleLines = useStore((s) => s.showIdleLines);
  const showGarage = useStore((s) => s.showGarage);
  const showUnknown = useStore((s) => s.showUnknown);
  const selected = useStore((s) => s.selected);
  const counts = new Map<string, number>();
  const lineIds = new Set<string>();
  for (const v of snapshot?.vehicles ?? []) {
    counts.set(v.r, (counts.get(v.r) ?? 0) + 1);
    const short = index?.routesById.get(v.r)?.short;
    if (isGarageRoute(v.r, short) && !showGarage) continue;
    if (isUnknownRoute(v.r, short) && !showUnknown) continue;
    lineIds.add(v.r);
  }

  const groups = KIND_ORDER.map((k) => ({
    kind: k,
    // Array.prototype.sort is stable: lines keep their numeric order inside each half.
    routes: (index?.routes ?? [])
      .filter((r) => routeKind(r) === k)
      .filter((r) => showIdleLines || (counts.get(r.id) ?? 0) > 0 || selected.includes(r.id))
      .sort((a, b) => Number((counts.get(b.id) ?? 0) > 0) - Number((counts.get(a.id) ?? 0) > 0)),
  })).filter((g) => g.routes.length);

  return (
    <div className="pb-4">
      <PanelHeader
        title={t("lines")}
        actions={
          snapshot ? (
            <span className="whitespace-nowrap pr-3 text-sm tabular-nums text-on-surface-variant">
              {t("linesOnMap", { n: lineIds.size })}
            </span>
          ) : undefined
        }
      />
      <PresetBar />
      {groups.map((g) => (
        <section key={g.kind} aria-label={t(KIND_LABEL[g.kind])}>
          <SectionTitle>{t(KIND_LABEL[g.kind])}</SectionTitle>
          {g.routes.map((r) => (
            <LineRow key={r.id} route={r} count={counts.get(r.id) ?? 0} />
          ))}
        </section>
      ))}
      <details className="px-2">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-3 text-sm font-medium text-primary">
          <Icon name="bus" size={18} />
          {t("liveVehicles")}
        </summary>
        <VehicleList />
      </details>
    </div>
  );
}
