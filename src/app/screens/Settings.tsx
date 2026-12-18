import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useT } from "../i18n";
import { useBack } from "../routes";
import { checkForUpdate, useUpdate } from "../native/updater";
import { isNative } from "../platform";
import { useStore, type Lang } from "../store";
import { SEEDS, type ThemeMode } from "../theme";
import { ensureTripPermission } from "../native/trip-notify";
import { EcartNative } from "../native/bridge";
import { Button, ListItem, PanelHeader, SectionTitle, Segmented, cx } from "../ui";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    addEventListener("beforeinstallprompt", on);
    return () => removeEventListener("beforeinstallprompt", on);
  }, []);
  return {
    available: !!evt,
    install: async () => {
      if (!evt) return;
      await evt.prompt();
      await evt.userChoice;
      setEvt(null);
    },
  };
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (b: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="state flex w-full items-center justify-between gap-4 rounded-xl px-4 py-3 text-left"
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={cx("flex h-8 w-13 shrink-0 items-center rounded-full border-2 px-1 transition-colors", checked ? "border-primary bg-primary" : "border-outline bg-surface-container-highest")}
      >
        <span className={cx("rounded-full transition-all", checked ? "size-6 translate-x-5 bg-on-primary" : "size-4 translate-x-0 bg-outline")} />
      </span>
    </button>
  );
}

function AppSection() {
  const t = useT();
  const autoInstall = useStore((s) => s.autoInstall);
  const setAutoInstall = useStore((s) => s.setAutoInstall);
  const { status, installed, latest } = useUpdate();
  const note =
    status === "checking"
      ? t("checking")
      : status === "uptodate"
        ? t("upToDate")
        : status === "error"
          ? t("updateCheckFailed")
          : status === "available" || status === "downloading" || status === "ready"
            ? t("updateAvailable")
            : null;
  return (
    <>
      <SectionTitle>{t("appSection")}</SectionTitle>
      <p className="px-4 text-sm text-on-surface-variant">
        {t("appVersion")}: {installed ? `${installed.version} (${installed.build})` : "..."} · {__COMMIT__}
      </p>
      <div className="flex items-center gap-3 px-4 pt-3">
        <Button icon="download" onClick={() => void checkForUpdate(true)}>
          {t("checkUpdates")}
        </Button>
        {note && <span className="text-sm text-on-surface-variant">{note}</span>}
      </div>
      <div className="pt-2">
        <Switch checked={autoInstall} onChange={setAutoInstall} label={t("autoInstall")} />
      </div>
      {latest?.notes && (
        <>
          <p className="px-4 pt-2 text-sm font-medium text-on-surface">
            {t("releaseNotes")} · {latest.tag}
          </p>
          <pre className="mx-4 mt-1 whitespace-pre-wrap break-words font-sans text-sm text-on-surface-variant">{latest.notes}</pre>
        </>
      )}
    </>
  );
}

export function SettingsScreen() {
  const t = useT();
  const back = useBack("/");
  const mode = useStore((s) => s.mode);
  const seed = useStore((s) => s.seed);
  const lang = useStore((s) => s.lang);
  const setMode = useStore((s) => s.setMode);
  const setSeed = useStore((s) => s.setSeed);
  const setLang = useStore((s) => s.setLang);
  const dynamicColor = useStore((s) => s.dynamicColor);
  const setDynamicColor = useStore((s) => s.setDynamicColor);
  const systemAccent = useStore((s) => s.systemAccent);
  const useSystem = isNative && !!systemAccent && dynamicColor;
  const devOptions = useStore((s) => s.devOptions);
  const setDevOptions = useStore((s) => s.setDevOptions);
  const showGarage = useStore((s) => s.showGarage);
  const setShowGarage = useStore((s) => s.setShowGarage);
  const showUnknown = useStore((s) => s.showUnknown);
  const setShowUnknown = useStore((s) => s.setShowUnknown);
  const showIdleLines = useStore((s) => s.showIdleLines);
  const setShowIdleLines = useStore((s) => s.setShowIdleLines);
  const autoPan = useStore((s) => s.autoPan);
  const setAutoPan = useStore((s) => s.setAutoPan);
  const tripNotify = useStore((s) => s.tripNotify);
  const setTripNotify = useStore((s) => s.setTripNotify);
  const dynamicMapColor = useStore((s) => s.dynamicMapColor);
  const setDynamicMapColor = useStore((s) => s.setDynamicMapColor);
  const dynamicLineColor = useStore((s) => s.dynamicLineColor);
  const setDynamicLineColor = useStore((s) => s.setDynamicLineColor);
  const navigate = useNavigate();
  const { available, install } = useInstallPrompt();

  return (
    <div className="pb-6">
      <PanelHeader title={t("settings")} onBack={back} backLabel={t("back")} />

      <SectionTitle>{t("language")}</SectionTitle>
      <div className="px-4">
        <Segmented<Lang>
          label={t("language")}
          value={lang}
          onChange={setLang}
          options={[
            { value: "ro", label: "🇷🇴 Română" },
            { value: "en", label: "🇬🇧 English" },
          ]}
        />
      </div>

      <SectionTitle>{t("theme")}</SectionTitle>
      <div className="px-4">
        <Segmented<ThemeMode>
          label={t("theme")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "system", label: t("themeSystem") },
            { value: "light", label: t("themeLight") },
            { value: "dark", label: t("themeDark") },
          ]}
        />
      </div>

      <SectionTitle>{t("color")}</SectionTitle>
      <div className="flex flex-wrap items-center gap-3 px-4" role="radiogroup" aria-label={t("color")}>
        {isNative && systemAccent && (
          <button
            type="button"
            role="radio"
            aria-checked={dynamicColor}
            onClick={() => setDynamicColor(true)}
            className={cx(
              "state flex h-11 items-center gap-2 rounded-full border-2 px-4 text-sm",
              dynamicColor ? "border-on-surface" : "border-outline-variant",
            )}
          >
            <span className="size-5 rounded-full" style={{ background: systemAccent }} />
            {t("dynamicColor")}
          </button>
        )}
        {SEEDS.map((s) => (
          <button
            key={s.hex}
            type="button"
            role="radio"
            aria-checked={!useSystem && seed.toLowerCase() === s.hex}
            aria-label={s.name}
            title={s.name}
            onClick={() => {
              setDynamicColor(false);
              setSeed(s.hex);
            }}
            className={cx(
              "state size-11 rounded-full border-4",
              !useSystem && seed.toLowerCase() === s.hex ? "border-on-surface" : "border-transparent",
            )}
            style={{ background: s.hex }}
          />
        ))}
        <label className="state relative grid size-11 cursor-pointer place-items-center rounded-full border border-outline text-xs">
          <span aria-hidden="true">+</span>
          <input
            type="color"
            aria-label={t("color")}
            value={/^#[0-9a-f]{6}$/i.test(seed) ? seed : "#1565c0"}
            onChange={(e) => {
              setDynamicColor(false);
              setSeed(e.target.value);
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>

      <SectionTitle>{t("map")}</SectionTitle>
      <Switch
        checked={tripNotify}
        onChange={(on) => {
          setTripNotify(on);
          if (on) void ensureTripPermission();
        }}
        label={t("tripNotify")}
      />
      <p className="px-4 pb-2 text-sm text-on-surface-variant">{t("tripNotifyHint")}</p>
      <p className="px-4 pb-2 text-sm text-on-surface-variant">{t("batteryHint")}</p>
      {isNative && (
        <div className="px-4 pb-2">
          <Button variant="tonal" icon="settings" onClick={() => void EcartNative.openAppSettings().catch(() => undefined)}>
            {t("notificationSettings")}
          </Button>
        </div>
      )}
      <Switch checked={autoPan} onChange={setAutoPan} label={t("autoPan")} />
      <Switch checked={dynamicLineColor} onChange={setDynamicLineColor} label={t("dynamicLineColor")} />
      <Switch checked={dynamicMapColor} onChange={setDynamicMapColor} label={t("dynamicMapColor")} />
      <Switch checked={showGarage} onChange={setShowGarage} label={t("showGarage")} />
      <Switch checked={showUnknown} onChange={setShowUnknown} label={t("showUnknown")} />
      <Switch checked={showIdleLines} onChange={setShowIdleLines} label={t("showIdleLines")} />

      {available && !isNative && (
        <div className="px-4 pt-6">
          <Button icon="download" onClick={install}>
            {t("install")}
          </Button>
        </div>
      )}

      {isNative && <AppSection />}

      <SectionTitle>{t("about")}</SectionTitle>
      <p className="px-4 text-sm leading-relaxed text-on-surface-variant">{t("credits")}</p>

      <SectionTitle>{t("devOptions")}</SectionTitle>
      <Switch checked={devOptions} onChange={setDevOptions} label={t("devOptions")} />
      {devOptions && <ListItem title={t("vehiclePhotos")} onClick={() => navigate("/settings/photos")} />}
    </div>
  );
}
