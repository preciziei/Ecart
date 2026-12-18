import { useNavigate } from "react-router-dom";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { useStore } from "../store";
import { FilterChip, IconButton, LineBadge } from "../ui";
import { LinesScreen } from "./Lines";
import { VehiclesScreen } from "./Vehicles";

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

/** The selected lines as removable chips. Hidden when the map is showing every line. */
export function SelectedChips() {
  const t = useT();
  const { index } = useData();
  const selected = useStore((s) => s.selected);
  const toggle = useStore((s) => s.toggleRoute);
  const clear = useStore((s) => s.clearSelected);
  if (!selected.length) return null;
  return (
    <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1" role="group" aria-label={t("selectedLines")}>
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
      <VehiclesScreen embedded />
    </div>
  );
}
