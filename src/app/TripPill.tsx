import { useState } from "react";
import type { TripPhase } from "../shared/trip";
import { useT } from "./i18n";
import { Icon, type IconName } from "./icons";
import { ETA_NOW_SEC, fmtEta } from "./lib/format";
import { useStore } from "./store";
import { TripCard } from "./screens/Trip";
import { useActiveTrip } from "./trip-state";
import { kindIcon, LineBadge, cx } from "./ui";

function phaseIcon(phase: TripPhase | undefined, type: number | undefined, missing: boolean): IconName {
  if (missing) return "warning";
  if (phase === "alight" || phase === "arrived") return "flag";
  if (phase === "waiting") return "history";
  if (phase === "passed") return "warning";
  return kindIcon(type);
}

/** Collapsed trip status. On the phone, tap it to return to the trip sheet. */
export function TripPill({
  className,
  expand = "down",
  expandable = true,
}: {
  className?: string;
  expand?: "up" | "down";
  expandable?: boolean;
}) {
  const t = useT();
  const view = useActiveTrip();
  const [open, setOpen] = useState(false);
  const trip = view.trip;
  if (!trip) return null;

  const p = view.progress;
  let text = t("pickStart");
  let eta: string | undefined;
  if (view.missing) text = t("tripMissing");
  else if (!trip.from) text = t("pickStart");
  else if (p?.phase === "alight") {
    text = t("getOffNext");
    eta = p.secsToDest != null ? fmtEta(p.secsToDest, t("now")) : undefined;
  } else if (p?.phase === "arrived") text = t("arrived");
  else if (p?.phase === "riding") {
    text = t("getOffIn", { n: p.stopsToDest, t: p.secsToDest != null ? fmtEta(p.secsToDest, t("now")) : "–" });
    eta = p.secsToDest != null ? fmtEta(p.secsToDest, t("now")) : undefined;
  } else if (p?.phase === "waiting") {
    const due = p.secsToBoard != null && p.secsToBoard < ETA_NOW_SEC;
    if (due) text = t("boardNow");
    else {
      text = t("boardInShort", { t: p.secsToBoard != null ? fmtEta(p.secsToBoard, t("now")) : "–" });
      eta = p.secsToBoard != null ? fmtEta(p.secsToBoard, t("now")) : undefined;
    }
  } else if (p?.phase === "passed") text = t("missedStop");

  return (
    <div className={cx("flex gap-2", expand === "up" ? "flex-col-reverse" : "flex-col", className)}>
      <button
        type="button"
        aria-label={t("activeTrip")}
        aria-expanded={expandable && open}
        onClick={() => {
          if (!expandable) return;
          if (expand === "up") {
            useStore.getState().setTripSheet(true);
            useStore.getState().setPanel("small");
            return;
          }
          setOpen((v) => !v);
        }}
        className="state flex h-14 w-full items-center gap-2 rounded-full bg-surface-container-high pr-3 pl-2 text-left shadow-elev3"
      >
        {view.route ? <LineBadge route={view.route} /> : <Icon name="bus" className="ml-2 text-primary" />}
        <Icon name={phaseIcon(p?.phase, view.route?.type, view.missing)} size={18} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm text-on-surface" aria-live="polite">
          {text}
        </span>
        {eta && <span className="shrink-0 text-base font-medium tabular-nums text-on-surface">{eta}</span>}
      </button>
      {open && (
        <div className={expand === "up" ? "max-h-[50vh] overflow-y-auto" : undefined}>
          <TripCard />
        </div>
      )}
    </div>
  );
}
