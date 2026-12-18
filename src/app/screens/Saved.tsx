import { useNavigate } from "react-router-dom";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { haptic } from "../native/haptics";
import { paths } from "../routes";
import { useStore } from "../store";
import { LineBadge, ListItem, PanelHeader, SectionTitle, IconButton, SwipeToDismiss, toast } from "../ui";
import { NextChips, StopTitle, useArrivals } from "./common";

function StopRow({ id, star, onRemove }: { id: string; star?: boolean; onRemove?: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const { index } = useData();
  const arrivals = useArrivals(id);
  const stop = index?.stopsById.get(id);
  if (!stop) return null;
  const row = (
    <ListItem
      leading={<Icon name={star ? "star" : "history"} className={star ? "text-primary" : "text-on-surface-variant"} />}
      title={<StopTitle id={id} name={stop.name} />}
      subtitle={<NextChips arrivals={arrivals} />}
      onClick={() => navigate(paths.stop(id))}
      trailingAction={onRemove && <IconButton icon="close" label={t("removeRecent")} size={20} onClick={onRemove} />}
    />
  );
  return onRemove ? <SwipeToDismiss onDismiss={onRemove}>{row}</SwipeToDismiss> : row;
}

export function SavedScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { index } = useData();
  const favorites = useStore((s) => s.favorites);
  const places = useStore((s) => s.places);
  const allRecents = useStore((s) => s.recentStops);
  const recents = allRecents.filter((id) => !favorites.includes(id));
  const removeRecent = useStore((s) => s.removeRecent);
  const clearRecents = useStore((s) => s.clearRecents);
  const restoreRecents = useStore((s) => s.restoreRecents);
  const undoable = (fn: () => void) => {
    const prev = allRecents;
    haptic("light");
    fn();
    toast(t("removed"), { label: t("undo"), onClick: () => restoreRecents(prev) });
  };
  const presets = useStore((s) => s.presets);
  const setSelected = useStore((s) => s.setSelected);
  const deletePreset = useStore((s) => s.deletePreset);
  const restorePresets = useStore((s) => s.restorePresets);
  const removePreset = (id: string) => {
    const prev = presets;
    haptic("light");
    deletePreset(id);
    toast(t("removed"), { label: t("undo"), onClick: () => restorePresets(prev) });
  };

  return (
    <div className="pb-4">
      <PanelHeader title={t("saved")} />
      {places.length > 0 && (
        <>
          <SectionTitle>{t("places")}</SectionTitle>
          {places.map((p) => (
            <ListItem
              key={p.slot}
              leading={<Icon name={p.slot === "home" ? "home" : "work"} className="text-primary" />}
              title={t(p.slot)}
              subtitle={p.name}
              onClick={() => {
                useStore.getState().setDestination({ name: p.name, lat: p.lat, lon: p.lon });
                navigate("/search");
              }}
              trailingAction={
                <IconButton
                  icon="close"
                  label={t("clear")}
                  size={20}
                  onClick={() => useStore.getState().clearPlace(p.slot)}
                />
              }
            />
          ))}
        </>
      )}
      <SectionTitle>{t("favorites")}</SectionTitle>
      {favorites.length === 0 && <p className="px-4 py-3 text-on-surface-variant">{t("noFavorites")}</p>}
      {favorites.map((id) => (
        <StopRow key={id} id={id} star />
      ))}

      {presets.length > 0 && (
        <>
          <SectionTitle>{t("presets")}</SectionTitle>
          {presets.map((p) => (
            <SwipeToDismiss key={p.id} onDismiss={() => removePreset(p.id)}>
              <ListItem
                title={p.name}
                subtitle={
                  <span className="flex flex-wrap gap-1 pt-1">
                    {p.routes.map((rid) => {
                      const r = index?.routesById.get(rid);
                      return r ? <LineBadge key={rid} route={r} size="sm" /> : null;
                    })}
                  </span>
                }
                onClick={() => {
                  setSelected(p.routes);
                  navigate("/");
                }}
                trailingAction={
                  <IconButton icon="close" label={t("deletePreset", { name: p.name })} size={20} onClick={() => removePreset(p.id)} />
                }
              />
            </SwipeToDismiss>
          ))}
        </>
      )}

      {recents.length > 0 && (
        <>
          <SectionTitle
            action={
              <button
                type="button"
                onClick={() => undoable(clearRecents)}
                className="state -mr-2 rounded-full px-3 py-1.5 text-sm font-medium text-primary"
              >
                {t("clearRecents")}
              </button>
            }
          >
            {t("recents")}
          </SectionTitle>
          {recents.map((id) => (
            <StopRow key={id} id={id} onRemove={() => undoable(() => removeRecent(id))} />
          ))}
        </>
      )}
    </div>
  );
}
