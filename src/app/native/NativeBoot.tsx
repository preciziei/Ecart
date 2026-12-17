import { App } from "@capacitor/app";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useData } from "../data";
import { useT } from "../i18n";
import { isNative } from "../platform";
import { runBackHandlers } from "./back";
import { hideSplash } from "./system";
import { installUpdate, startUpdater, useUpdate } from "./updater";

/** Native-only glue: splash, back button, update checks and the update snackbar. Renders nothing on the web. */
export function NativeBoot() {
  if (!isNative) return null;
  return <NativeBootInner />;
}

function NativeBootInner() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { loading, error } = useData();

  // Keep the splash until the static bundle is in (or it failed, or a few seconds passed).
  useEffect(() => {
    if (!loading || error) hideSplash();
  }, [loading, error]);
  useEffect(() => {
    const id = setTimeout(hideSplash, 6000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    startUpdater();
  }, []);

  // Back: close/collapse the sheet, then go back in history, then leave the app from the map.
  useEffect(() => {
    const sub = App.addListener("backButton", () => {
      if (runBackHandlers()) return;
      if (pathname === "/") {
        void App.exitApp();
        return;
      }
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      if (idx > 0) navigate(-1);
      else navigate("/", { replace: true });
    });
    return () => void sub.then((h) => h.remove());
  }, [pathname, navigate]);

  const status = useUpdate((s) => s.status);
  const percent = useUpdate((s) => s.percent);
  const needsPermission = useUpdate((s) => s.needsPermission);
  if (status !== "available" && status !== "downloading" && status !== "ready" && status !== "installing") return null;

  const label =
    status === "downloading"
      ? t("updateDownloading", { n: percent })
      : status === "installing"
        ? t("updateInstalling")
        : needsPermission
          ? t("updatePermission")
          : status === "ready"
            ? t("updateReady")
            : t("updateAvailable");
  const action = status === "ready" ? t("updateRestart") : status === "available" ? t("updateInstall") : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fade-in pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-bottom)+9rem)] z-50 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-inverse-surface py-3 pl-4 pr-4 text-sm text-inverse-on-surface shadow-elev3">
        <span>{label}</span>
        {action && (
          <button
            type="button"
            onClick={() => void installUpdate()}
            className="-my-2 -mr-2 ml-2 rounded-full px-3 py-2 font-medium text-inverse-primary"
          >
            {action}
          </button>
        )}
      </div>
    </div>
  );
}
