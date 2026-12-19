import { useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { RouteInfo } from "../shared/types";
import { Icon, type IconName } from "./icons";
import { hexToCss, onColor } from "./lib/format";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function kindIcon(type: number | undefined): IconName {
  if (type === 0) return "tram";
  if (type === 11) return "trolley";
  return "bus";
}

/** Line number in its route color. `dim` is a line with nothing running: outline instead of the line color. */
export function LineBadge({
  route,
  size = "md",
  dim = false,
}: {
  route: Pick<RouteInfo, "short" | "color"> & { type?: number };
  size?: "sm" | "md" | "lg";
  dim?: boolean;
}) {
  const sizes = { sm: "h-5 min-w-7 px-1.5 text-[11px]", md: "h-7 min-w-9 px-2 text-sm", lg: "h-9 min-w-12 px-3 text-lg" };
  const glyph = size === "sm" || route.type == null ? null : kindIcon(route.type);
  return (
    <span
      className={cx("inline-flex shrink-0 items-center justify-center gap-1 rounded-lg font-bold leading-none tabular-nums", sizes[size])}
      style={
        dim
          ? { background: "var(--md-outline)", color: "var(--md-surface)" }
          : { background: hexToCss(route.color), color: onColor(route.color) }
      }
    >
      {glyph && <Icon name={glyph} size={size === "lg" ? 16 : 12} />}
      {route.short}
    </span>
  );
}

export function FilterChip({
  selected,
  onClick,
  children,
  leading,
  label,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  leading?: ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      role={selected === undefined ? undefined : "checkbox"}
      aria-checked={selected}
      aria-label={label}
      onClick={onClick}
      className={cx(
        "state inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium",
        selected
          ? "border-transparent bg-secondary-container text-on-secondary-container"
          : "border-outline bg-surface-container-low text-on-surface-variant",
      )}
    >
      {selected ? <Icon name="check" size={18} /> : leading}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  active,
  className,
  size = 24,
  ...rest
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  size?: number;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "state grid size-12 shrink-0 place-items-center rounded-full",
        active ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Fab({
  icon,
  label,
  onClick,
  active,
  small,
  busy,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  active?: boolean;
  small?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "state grid place-items-center rounded-2xl shadow-elev3",
        small ? "size-12" : "size-14",
        active ? "bg-primary text-on-primary" : "bg-primary-container text-on-primary-container",
        busy && "pulse",
      )}
    >
      <Icon name={icon} size={24} />
    </button>
  );
}

export function Button({
  variant = "filled",
  icon,
  size = "md",
  children,
  className,
  ...rest
}: {
  variant?: "filled" | "tonal" | "outlined" | "text";
  icon?: IconName;
  size?: "md" | "lg";
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    filled: "bg-primary text-on-primary",
    tonal: "bg-secondary-container text-on-secondary-container",
    outlined: "border border-outline text-primary",
    text: "text-primary",
  } as const;
  return (
    <button
      type="button"
      className={cx(
        "state inline-flex items-center justify-center gap-2 rounded-full font-medium disabled:opacity-40",
        size === "lg" ? "h-14 px-6 text-base" : "h-10 px-5 text-sm",
        variant === "text" && "px-3",
        styles[variant],
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === "lg" ? 22 : 18} />}
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex h-10 overflow-hidden rounded-full border border-outline">
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "state flex-1 truncate px-3 text-sm font-medium",
            i > 0 && "border-l border-outline",
            o.value === value ? "bg-secondary-container text-on-secondary-container" : "text-on-surface",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ListItem({
  leading,
  title,
  subtitle,
  trailing,
  trailingAction,
  onClick,
  selected,
}: {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  /** Rendered as a sibling of the row button (never nested), e.g. an IconButton. */
  trailingAction?: ReactNode;
  onClick?: () => void;
  selected?: boolean;
}) {
  const body = (
    <>
      {leading && <span className="grid min-w-10 shrink-0 place-items-center">{leading}</span>}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-base text-on-surface">{title}</span>
        {subtitle && <span className="line-clamp-2 text-sm text-on-surface-variant">{subtitle}</span>}
      </span>
      {trailing && <span className="shrink-0 text-sm text-on-surface-variant">{trailing}</span>}
    </>
  );
  const cls = cx(
    "state flex min-h-14 w-full items-center gap-3 px-4 py-2",
    selected && "bg-secondary-container/50",
  );
  const row = onClick ? (
    <button type="button" onClick={onClick} className={trailingAction ? cx(cls, "min-w-0 flex-1") : cls}>
      {body}
    </button>
  ) : (
    <div className={trailingAction ? cx(cls, "min-w-0 flex-1") : cls}>{body}</div>
  );
  if (!trailingAction) return row;
  return (
    <div className="flex w-full items-center pr-1">
      {row}
      {trailingAction}
    </div>
  );
}

/** Swipe horizontally to dismiss. The accessible alternative is the row's own remove button. */
export function SwipeToDismiss({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const st = useRef<{ x: number; y: number; t: number; active: boolean; id: number } | null>(null);
  const moved = useRef(false);
  const width = useRef(300);

  const finish = (cancel: boolean) => {
    const s = st.current;
    st.current = null;
    setDrag(false);
    if (!s?.active || cancel) return setDx(0);
    const v = Math.abs(dx) / Math.max(1, performance.now() - s.t);
    if (Math.abs(dx) > width.current * 0.4 || (v > 0.5 && Math.abs(dx) > 40)) {
      setDx(Math.sign(dx) * width.current);
      setTimeout(onDismiss, 150);
    } else setDx(0);
  };

  return (
    <div
      className="overflow-hidden"
      style={{ touchAction: "pan-y" }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        width.current = e.currentTarget.clientWidth || 300;
        st.current = { x: e.clientX, y: e.clientY, t: performance.now(), active: false, id: e.pointerId };
        moved.current = false;
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s || s.id !== e.pointerId) return;
        const ddx = e.clientX - s.x;
        if (!s.active) {
          if (Math.abs(e.clientY - s.y) > 10 && Math.abs(e.clientY - s.y) > Math.abs(ddx)) {
            st.current = null;
            return;
          }
          if (Math.abs(ddx) < 10) return;
          s.active = true;
          s.t = performance.now();
          moved.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(true);
        }
        setDx(ddx);
      }}
      onPointerUp={() => finish(false)}
      onPointerCancel={() => finish(true)}
      onClickCapture={(e) => {
        if (moved.current) {
          e.stopPropagation();
          e.preventDefault();
          moved.current = false;
        }
      }}
    >
      <div
        style={{
          transform: `translateX(${dx}px)`,
          opacity: 1 - Math.min(1, Math.abs(dx) / (width.current * 1.2)),
          transition: drag ? "none" : "transform 150ms ease-out, opacity 150ms ease-out",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action, icon }: { children: ReactNode; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex items-center justify-between px-4 pb-1 pt-4">
      <h2 className="flex items-center gap-2 text-sm font-medium text-primary">
        {icon && <Icon name={icon} size={18} />}
        {children}
      </h2>
      {action}
    </div>
  );
}

export function PanelHeader({
  title,
  subtitle,
  onBack,
  backLabel,
  leading,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  leading?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-h-16 items-center gap-1 px-2 pr-1">
      {onBack && <IconButton icon="back" label={backLabel ?? "Back"} onClick={onBack} />}
      <div className={cx("flex min-w-0 flex-1 items-center gap-3", !onBack && "pl-2")}>
        {leading}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-medium leading-tight text-on-surface">{title}</h1>
          {subtitle && <p className="truncate text-sm text-on-surface-variant">{subtitle}</p>}
        </div>
      </div>
      {actions}
    </header>
  );
}

/** Live / estimated marker next to an arrival time. */
export function QualityDot({ q, live, estimated }: { q: 0 | 1 | 2; live: string; estimated: string }) {
  const good = q === 2;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        good ? "bg-tertiary-container text-on-tertiary-container" : "bg-surface-container-highest text-on-surface-variant",
      )}
    >
      <span className={cx("size-1.5 rounded-full bg-current", good && "pulse")} />
      {good ? live : estimated}
    </span>
  );
}

/* ---------- snackbar ---------- */

export interface ToastAction {
  label: string;
  onClick: () => void;
}

let toastMsg: { id: number; text: string; action?: ToastAction } | null = null;
const toastListeners = new Set<() => void>();

export function toast(text: string, action?: ToastAction) {
  toastMsg = { id: Date.now(), text, action };
  toastListeners.forEach((l) => l());
  const id = toastMsg.id;
  setTimeout(() => {
    if (toastMsg?.id === id) {
      toastMsg = null;
      toastListeners.forEach((l) => l());
    }
  }, action ? 6000 : 3500);
}

export function Snackbar() {
  const msg = useSyncExternalStore(
    (cb) => {
      toastListeners.add(cb);
      return () => toastListeners.delete(cb);
    },
    () => toastMsg,
    () => null,
  );
  if (!msg) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fade-in pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-inverse-surface py-3 pl-4 pr-4 text-sm text-inverse-on-surface shadow-elev3">
        <span>{msg.text}</span>
        {msg.action && (
          <button
            type="button"
            onClick={() => {
              msg.action!.onClick();
              toastMsg = null;
              toastListeners.forEach((l) => l());
            }}
            className="-my-2 -mr-2 ml-2 rounded-full px-3 py-2 font-medium text-inverse-primary"
          >
            {msg.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
