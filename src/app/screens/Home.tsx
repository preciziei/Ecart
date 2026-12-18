import { useNavigate } from "react-router-dom";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { isGarageRoute } from "../lib/format";
import { useStore } from "../store";
import { FilterChip, IconButton, LineBadge } from "../ui";
import { LinesScreen } from "./Lines";

/** Tap target that opens the search screen, shaped like an M3 search bar. */
export function SearchPill() {
  const t = useT();
  const navigate = useNavigate();
  return (
    <div className="flex h-14 items-center rounded-full bg-surface-container-high pl-1 pr-1 shadow-elev2">
      <button
        type="button"
        onClick={() => navigate("/search")}
        className="state flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full pl-4 text-left text-on-surface-variant"
        aria-label={t("search")}
      >
        <Icon name="search" />
        <span className="truncate text-base">{t("searchPlaceholder")}</span>
      </button>
      <IconButton icon="settings" label={t("settings")} onClick={() => navigate("/settings")} />
    </div>
  );
}

/** The selected lines as removable chips, plus a shortcut to pick more. */
export function SelectedChips() {
  const t = useT();
  const navigate = useNavigate();
  const { index, snapshot } = useData();
  const selected = useStore((s) => s.selected);
  const showGarage = useStore((s) => s.showGarage);
  const toggle = useStore((s) => s.toggleRoute);
  const clear = useStore((s) => s.clearSelected);
  return (
    <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1" role="group" aria-label={t("selectedLines")}>
      <FilterChip leading={<Icon name="add" size={18} />} onClick={() => navigate("/lines")}>
        {selected.length ? t("lines") : t("pickLines")}
      </FilterChip>
      {selected.map((id) => {
        const r = index?.routesById.get(id);
        if (!r) return null;
        return (
          <FilterChip key={id} selected label={`${t("line")} ${r.short}`} onClick={() => toggle(id)}>
            <LineBadge route={r} size="sm" />
          </FilterChip>
        );
      })}
      {selected.length > 1 && (
        <FilterChip leading={<Icon name="close" size={18} />} onClick={clear}>
          {t("clear")}
        </FilterChip>
      )}
      {!selected.length && snapshot && (
        <span className="self-center whitespace-nowrap rounded-full bg-surface-container-high/90 px-3 py-1 text-xs text-on-surface-variant">
          {t("vehiclesOnMap", {
            n: snapshot.vehicles.filter((v) => showGarage || !isGarageRoute(v.r, index?.routesById.get(v.r)?.short)).length,
          })}
        </span>
      )}
    </div>
  );
}

/** Desktop side panel on the map tab: search, selection and the line picker. */
export function HomePanel() {
  return (
    <div className="flex flex-col gap-2 p-3">
      <SearchPill />
      <SelectedChips />
      <LinesScreen embedded />
    </div>
  );
}
