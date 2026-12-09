/**
 * Thèmes prédéfinis de l'interface. Une instance en choisit un (`branding.theme`) et peut surcharger
 * ses couleurs de marque et de statut (`branding.colors`).
 */

export const THEME_IDS = ["classic", "ocean", "contrast", "dark"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEME_COLOR_KEYS = ["primary", "accent", "passed", "failed", "flaky", "skipped", "empty"] as const;
export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export const NEUTRAL_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type NeutralStep = (typeof NEUTRAL_STEPS)[number];

export interface Theme {
  id: ThemeId;
  label: string;
  mode: "light" | "dark";
  /** Couleurs de marque et de statut. */
  colors: Record<ThemeColorKey, string>;
  /** Fond de la page, derrière les cartes. */
  background: string;
  /** Surface des cartes (remplace `white`). */
  surface: string;
  /** Échelle neutre (remplace `slate`) : du plus proche de la surface au plus contrasté. */
  neutral: Record<NeutralStep, string>;
}

/** Échelle `slate` de Tailwind : neutres des thèmes clairs. */
const SLATE: Theme["neutral"] = {
  50: "#f8fafc",
  100: "#f1f5f9",
  200: "#e2e8f0",
  300: "#cbd5e1",
  400: "#94a3b8",
  500: "#64748b",
  600: "#475569",
  700: "#334155",
  800: "#1e293b",
  900: "#0f172a",
  950: "#020617",
};

export const THEMES: Record<ThemeId, Theme> = {
  classic: {
    id: "classic",
    label: "Classique",
    mode: "light",
    colors: {
      primary: "#2563eb",
      accent: "#0ea5e9",
      passed: "#76b09a",
      failed: "#933f4d",
      flaky: "#e6b35f",
      skipped: "#a3a3a3",
      empty: "#f3f4f6",
    },
    background: "#f6f8fa",
    surface: "#ffffff",
    neutral: SLATE,
  },
  ocean: {
    id: "ocean",
    label: "Océan",
    mode: "light",
    colors: {
      primary: "#0e7490",
      accent: "#6366f1",
      passed: "#3fa796",
      failed: "#b4475a",
      flaky: "#d9a441",
      skipped: "#94a3b8",
      empty: "#eef2f6",
    },
    background: "#f2f7f9",
    surface: "#ffffff",
    neutral: SLATE,
  },
  contrast: {
    id: "contrast",
    label: "Contraste élevé",
    mode: "light",
    colors: {
      primary: "#1d4ed8",
      accent: "#7c3aed",
      passed: "#15803d",
      failed: "#b91c1c",
      flaky: "#b45309",
      skipped: "#525252",
      empty: "#e5e7eb",
    },
    background: "#ffffff",
    surface: "#ffffff",
    // Textes secondaires plus foncés que `slate` pour dépasser largement AA.
    neutral: { ...SLATE, 300: "#94a3b8", 400: "#64748b", 500: "#475569", 600: "#334155", 700: "#1e293b" },
  },
  dark: {
    id: "dark",
    label: "Sombre",
    mode: "dark",
    colors: {
      primary: "#60a5fa",
      accent: "#38bdf8",
      passed: "#7cc4a8",
      failed: "#e07a8a",
      flaky: "#f0c674",
      skipped: "#8b8b8b",
      empty: "#1e293b",
    },
    background: "#070d1a",
    surface: "#0f172a",
    neutral: {
      50: "#111a2e",
      100: "#16213a",
      200: "#1e293b",
      300: "#334155",
      400: "#7c8aa0",
      500: "#94a3b8",
      600: "#cbd5e1",
      700: "#e2e8f0",
      800: "#f1f5f9",
      900: "#f8fafc",
      950: "#ffffff",
    },
  },
};

/** Thème choisi, avec les surcharges de couleurs de l'instance. */
export function resolveTheme(id: ThemeId, overrides: Partial<Record<ThemeColorKey, string>> = {}): Theme {
  const base = THEMES[id];
  const colors = { ...base.colors };
  for (const key of THEME_COLOR_KEYS) {
    const value = overrides[key];
    if (value) colors[key] = value.toLowerCase();
  }
  return { ...base, colors, neutral: { ...base.neutral } };
}
