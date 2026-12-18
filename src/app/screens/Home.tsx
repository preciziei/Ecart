import { useNavigate } from "react-router-dom";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { useStore } from "../store";
import { FilterChip, IconButton, LineBadge } from "../ui";

/** One search field over the map. Settings sits beside it on a phone; the rail has it on desktop. */
export function TopBar({ desktop }: { desktop: boolean }) {
  const t = useT();
  const navigate = useNavigate();
  const selected = useStore((s) => s.selected);
  const openSearch = () => {
    useStore.getState().setDestination(null);
    useStore.getState().setTripSheet(false);
    navigate("/search");
  };
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={openSearch}
        className="state flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface-container-high px-5 text-left text-on-surface-variant shadow-elev2"
        aria-label={t("whereTo")}
      >
        <Icon name="search" />
        <span className="truncate text-base">{t("whereTo")}</span>
      </button>
      {selected.length > 0 && (
        <button
          type="button"
          onClick={() => navigate("/lines")}
          aria-label={t("filtered")}
          className="state grid size-14 shrink-0 place-items-center rounded-full bg-secondary-container text-sm font-bold text-on-secondary-container tabular-nums shadow-elev2"
        >
          {selected.length}
        </button>
      )}
      {!desktop && (
        <IconButton
          icon="settings"
          label={t("settings")}
          className="bg-surface-container-high shadow-elev2"
          onClick={() => {
            useStore.getState().setTripSheet(false);
            useStore.getState().setPanel("big");
            navigate("/settings");
          }}
        />
      )}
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
