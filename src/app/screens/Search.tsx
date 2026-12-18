import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../data";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { norm } from "../lib/format";
import { haptic } from "../native/haptics";
import { paths, useBack } from "../routes";
import { useStore } from "../store";
import { IconButton, LineBadge, ListItem, SectionTitle, toast } from "../ui";
import { StopTitle } from "./common";

const MAX_STOPS = 30;

export function SearchScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/");
  const { index } = useData();
  const recents = useStore((s) => s.recentStops);
  const favorites = useStore((s) => s.favorites);
  const removeRecent = useStore((s) => s.removeRecent);
  const restoreRecents = useStore((s) => s.restoreRecents);
  const [q, setQ] = useState("");
  const nq = norm(q);

  const results = useMemo(() => {
    if (!index || !nq) return null;
    const routes = index.routes.filter((r) => norm(r.short).startsWith(nq) || norm(r.long).includes(nq)).slice(0, 12);
    const starts: typeof stops = [];
    const contains: typeof stops = [];
    const stops = [...index.stopsById.values()];
    for (const s of stops) {
      const n = norm(s.name);
      if (n.startsWith(nq)) starts.push(s);
      else if (n.includes(nq)) contains.push(s);
    }
    return { routes, stops: [...starts, ...contains].slice(0, MAX_STOPS) };
  }, [index, nq]);

  const suggested = useMemo(
    () => [...new Set([...favorites, ...recents])].map((id) => index?.stopsById.get(id)).filter((s) => !!s),
    [favorites, recents, index],
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-1 px-2">
        <IconButton icon="back" label={t("back")} onClick={back} />
        <input
          autoFocus
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("search")}
          className="h-12 min-w-0 flex-1 rounded-full bg-surface-container-high px-5 text-base outline-none focus:ring-2 focus:ring-primary"
        />
        {q && <IconButton icon="close" label={t("clear")} onClick={() => setQ("")} />}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {results && results.routes.length === 0 && results.stops.length === 0 && (
          <p className="px-4 py-6 text-on-surface-variant">{t("noResults")}</p>
        )}
        {results && results.routes.length > 0 && (
          <>
            <SectionTitle>{t("lines")}</SectionTitle>
            {results.routes.map((r) => (
              <ListItem
                key={r.id}
                leading={<LineBadge route={r} size="lg" />}
                title={r.long || r.short}
                onClick={() => navigate(paths.line(r.id))}
              />
            ))}
          </>
        )}
        {results && results.stops.length > 0 && (
          <>
            <SectionTitle>{t("stops")}</SectionTitle>
            {results.stops.map((s) => (
              <ListItem
                key={s.id}
                leading={<Icon name="stop" className="text-on-surface-variant" />}
                title={<StopTitle id={s.id} name={s.name} />}
                subtitle={[...(index?.stopRoutes.get(s.id) ?? [])]
                  .map((rid) => index?.routesById.get(rid)?.short)
                  .filter(Boolean)
                  .join(", ")}
                onClick={() => navigate(paths.stop(s.id))}
              />
            ))}
          </>
        )}
        {!results && suggested.length > 0 && (
          <>
            <SectionTitle>{t("recents")}</SectionTitle>
            {suggested.map((s) => (
              <ListItem
                key={s!.id}
                leading={<Icon name={favorites.includes(s!.id) ? "star" : "history"} className="text-on-surface-variant" />}
                title={<StopTitle id={s!.id} name={s!.name} />}
                onClick={() => navigate(paths.stop(s!.id))}
                trailingAction={
                  favorites.includes(s!.id) ? undefined : (
                    <IconButton
                      icon="close"
                      label={t("removeRecent")}
                      size={20}
                      onClick={() => {
                        const prev = recents;
                        haptic("light");
                        removeRecent(s!.id);
                        toast(t("removed"), { label: t("undo"), onClick: () => restoreRecents(prev) });
                      }}
                    />
                  )
                }
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
