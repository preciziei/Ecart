import { useEffect, useId, useRef, useState } from "react";
import { useT } from "./i18n";
import { useBackHandler } from "./native/back";
import { useStore } from "./store";
import { Button, IconButton } from "./ui";

export const DISCORD_INVITE = "https://discord.gg/AeeHD8w92v";

/** Startup notice about the architecture move. X hides it for this session; Don't show again persists. */
export function ArchNotice() {
  const t = useT();
  const hydrated = useStore((s) => s.hydrated);
  const hideArchNotice = useStore((s) => s.hideArchNotice);
  const setHideArchNotice = useStore((s) => s.setHideArchNotice);
  const [dismissed, setDismissed] = useState(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = hydrated && !hideArchNotice && !dismissed;

  const close = () => setDismissed(true);

  useBackHandler(() => {
    if (!open) return false;
    close();
    return true;
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    addEventListener("keydown", onKey, true);
    dialogRef.current?.focus();
    return () => removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-scrim/40 p-4"
      onClick={close}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="fade-in relative w-full max-w-md rounded-[28px] bg-surface-container-high p-6 text-on-surface shadow-elev3 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-2 right-2">
          <IconButton icon="close" label={t("close")} onClick={close} />
        </div>
        <p className="pr-10 text-4xl leading-none" aria-hidden="true">
          🎤🐌
        </p>
        <h2 id={titleId} className="mt-3 text-xl font-medium">
          {t("archNoticeTitle")}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">{t("archNoticeBody")}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="text" onClick={() => setHideArchNotice(true)}>
            {t("archNoticeHide")}
          </Button>
          <a
            href={DISCORD_INVITE}
            target="_blank"
            rel="noreferrer"
            className="state inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-on-primary"
          >
            {t("archNoticeJoin")}
          </a>
        </div>
      </div>
    </div>
  );
}
