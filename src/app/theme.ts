import {
  Hct,
  MaterialDynamicColors,
  SchemeTonalSpot,
  argbFromHex,
  hexFromArgb,
} from "@material/material-color-utilities";

/** Material 3 color roles exposed as CSS variables (--md-<kebab-name>) and Tailwind colors. */
export const ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondary",
  "onSecondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "onTertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "onErrorContainer",
  "background",
  "onBackground",
  "surface",
  "onSurface",
  "surfaceVariant",
  "onSurfaceVariant",
  "surfaceDim",
  "surfaceBright",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
  "outline",
  "outlineVariant",
  "inverseSurface",
  "inverseOnSurface",
  "inversePrimary",
  "scrim",
  "shadow",
] as const;

export type Role = (typeof ROLES)[number];
export type ThemeMode = "system" | "light" | "dark";

export const DEFAULT_SEED = "#1565c0";
/** Neutral seed for station screens, and for the sheet while a line or vehicle is open. */
export const GRAY_SEED = "#5f6368";

export const SEEDS: { name: string; hex: string }[] = [
  { name: "CTP", hex: "#1565c0" },
  { name: "Navy", hex: "#1a237e" },
  { name: "Cyan", hex: "#00838f" },
  { name: "Teal", hex: "#00796b" },
  { name: "Green", hex: "#2e7d32" },
  { name: "Lime", hex: "#9e9d24" },
  { name: "Amber", hex: "#ff8f00" },
  { name: "Orange", hex: "#e65100" },
  { name: "Brown", hex: "#6d4c41" },
  { name: "Rose", hex: "#c2185b" },
  { name: "Violet", hex: "#6750a4" },
  { name: "Indigo", hex: "#3949ab" },
  { name: "Gray", hex: "#5f6368" },
  { name: "Slate", hex: "#455a64" },
];

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export function buildScheme(seed: string, dark: boolean): Record<Role, string> {
  const hex = /^#[0-9a-f]{6}$/i.test(seed) ? seed : DEFAULT_SEED;
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(hex)), dark, 0);
  const colors = MaterialDynamicColors as unknown as Record<string, { getArgb(s: SchemeTonalSpot): number }>;
  const out = {} as Record<Role, string>;
  for (const role of ROLES) out[role] = hexFromArgb(colors[role].getArgb(scheme));
  return out;
}

export function prefersDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveDark(mode: ThemeMode): boolean {
  return mode === "dark" || (mode === "system" && prefersDark());
}

const LS_SEED = "ecart.seed";
const LS_MODE = "ecart.mode";

/**
 * Applies the theme to the document. Returns whether dark mode is active.
 * `live` paints over the seed for the current screen or trip and is never stored.
 */
export function applyTheme(seed: string, mode: ThemeMode, live: string | null = null): boolean {
  const dark = resolveDark(mode);
  const scheme = buildScheme(live ?? seed, dark);
  const root = document.documentElement;
  for (const role of ROLES) root.style.setProperty(`--md-${kebab(role)}`, scheme[role]);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", scheme.surface);
  try {
    localStorage.setItem(LS_SEED, seed);
    localStorage.setItem(LS_MODE, mode);
    localStorage.removeItem("ecart.accent");
  } catch {
    /* private mode: the theme just won't survive a reload before hydration */
  }
  return dark;
}

/** Synchronous boot values so the first paint already has the right colors. */
export function bootTheme(): { seed: string; mode: ThemeMode } {
  let seed = DEFAULT_SEED;
  let mode: ThemeMode = "system";
  try {
    seed = localStorage.getItem(LS_SEED) || DEFAULT_SEED;
    const m = localStorage.getItem(LS_MODE);
    if (m === "light" || m === "dark" || m === "system") mode = m;
  } catch {
    /* ignore */
  }
  return { seed, mode };
}
