import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LiveVehicle, RouteInfo } from "../../shared/types";
import { useData } from "../data";
import { useT } from "../i18n";
import { norm } from "../lib/format";
import { photoKey, type PhotoCredit } from "../photos";
import { paths, useBack } from "../routes";
import { LineBadge, ListItem, PanelHeader, SectionTitle } from "../ui";
import { photoFor } from "../vehicle-files";

type Row = { v: LiveVehicle; route: RouteInfo | undefined };

function byLabel(a: string, b: string): number {
  return photoKey(a).localeCompare(photoKey(b), undefined, { numeric: true });
}

export function PhotosScreen() {
  const t = useT();
  const navigate = useNavigate();
  const back = useBack("/settings");
  const { snapshot, index } = useData();
  const [q, setQ] = useState("");
  const nq = norm(q);

  const { withPhoto, missing } = useMemo(() => {
    const vehicles = [...(snapshot?.vehicles ?? [])].sort((a, b) => byLabel(a.label, b.label) || a.id.localeCompare(b.id));
    const withPhoto: (Row & { photo: PhotoCredit })[] = [];
    const missing: Row[] = [];
    for (const v of vehicles) {
      if (nq && !norm(v.label).includes(nq)) continue;
      const route = index?.routesById.get(v.r);
      const photo = photoFor(v.label);
      if (photo) withPhoto.push({ v, photo, route });
      else missing.push({ v, route });
    }
    return { withPhoto, missing };
  }, [snapshot, index, nq]);

  return (
    <div className="pb-4">
      <PanelHeader title={t("vehiclePhotos")} onBack={back} backLabel={t("back")} />
      <div className="px-4 pb-2">
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("photosFilter")}
          aria-label={t("photosFilter")}
          className="h-12 w-full rounded-full bg-surface-container-high px-5 text-base outline-none focus:ring-2 focus:ring-primary"
        />
      </div>
      {!snapshot && <p className="px-4 py-6 text-on-surface-variant">{t("loadingData")}</p>}
      {snapshot && withPhoto.length === 0 && missing.length === 0 && (
        <p className="px-4 py-6 text-on-surface-variant">{t("noResults")}</p>
      )}
      {(withPhoto.length > 0 || missing.length > 0) && (
        <>
          <SectionTitle>{t("photosWith", { n: withPhoto.length })}</SectionTitle>
          {withPhoto.map(({ v, photo, route }) => (
            <ListItem
              key={v.id}
              leading={route && <LineBadge route={route} />}
              title={v.label}
              subtitle={photo.image ? t("photoImage") : t("photoCredit")}
              onClick={() => navigate(paths.vehicle(v.id))}
            />
          ))}
          <SectionTitle>{t("photosMissing", { n: missing.length })}</SectionTitle>
          {missing.map(({ v, route }) => (
            <ListItem
              key={v.id}
              leading={route && <LineBadge route={route} />}
              title={v.label}
              onClick={() => navigate(paths.vehicle(v.id))}
            />
          ))}
        </>
      )}
    </div>
  );
}
