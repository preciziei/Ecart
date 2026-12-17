import { useCallback } from "react";
import { useMatch, useNavigate } from "react-router-dom";
import type { Focus } from "./map-data";

/** What the URL is pointing at, so the map can highlight and frame it. */
export function useFocus(): Focus {
  const v = useMatch("/vehicle/:id");
  const s = useMatch("/stop/:id");
  const l = useMatch("/line/:id");
  return {
    vehicleId: v ? decodeURIComponent(v.params.id!) : undefined,
    stopId: s ? decodeURIComponent(s.params.id!) : undefined,
    lineId: l ? decodeURIComponent(l.params.id!) : undefined,
  };
}

export const paths = {
  vehicle: (id: string) => `/vehicle/${encodeURIComponent(id)}`,
  stop: (id: string) => `/stop/${encodeURIComponent(id)}`,
  line: (id: string) => `/line/${encodeURIComponent(id)}`,
};

/** Go back in history when the app was navigated inside, otherwise to a fallback (deep links). */
export function useBack(fallback = "/") {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
