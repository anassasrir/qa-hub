import { NEUTRAL_STEPS, THEME_COLOR_KEYS, type Theme } from "@anassasrir/qa-hub-core/themes";
import { ensureContrast, mix, readableOn } from "./color";

/** Couleurs déclinées en fond teinté, bordure et texte. */
export const TONED_KEYS = ["primary", "accent", "passed", "failed", "flaky", "skipped"] as const;
export type TonedKey = (typeof TONED_KEYS)[number];

/** Déclinaisons d'une couleur sur la surface du thème. */
export function tones(color: string, theme: Theme) {
  const soft = mix(color, theme.surface, theme.mode === "dark" ? 0.2 : 0.14);
  return {
    soft,
    border: mix(color, theme.surface, 0.4),
    // Lisible (AA) sur la surface comme sur le fond teinté, qui est le plus contrasté des deux.
    strong: ensureContrast(color, soft, 4.5),
    on: readableOn(color),
  };
}

/** Variables CSS d'un thème : jetons `--qa-*` et palette neutre lue par Tailwind. */
export function themeVars(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {
    "--qa-bg": theme.background,
    "--qa-surface": theme.surface,
    "--color-white": theme.surface,
    // Valeurs de `display` pour les éléments propres à un mode (ex. logos en couleur en clair).
    "--qa-light-only": theme.mode === "light" ? "inline-block" : "none",
    "--qa-dark-only": theme.mode === "dark" ? "inline-block" : "none",
  };
  for (const key of THEME_COLOR_KEYS) vars[`--qa-${key}`] = theme.colors[key];
  for (const key of TONED_KEYS) {
    const t = tones(theme.colors[key], theme);
    vars[`--qa-${key}-soft`] = t.soft;
    vars[`--qa-${key}-border`] = t.border;
    vars[`--qa-${key}-strong`] = t.strong;
    vars[`--qa-on-${key}`] = t.on;
  }
  for (const step of NEUTRAL_STEPS) {
    vars[`--color-slate-${step}`] = theme.neutral[step];
    vars[`--color-gray-${step}`] = theme.neutral[step];
  }
  return vars;
}

/** Feuille appliquant le thème à toute la page. */
export function themeCss(theme: Theme, selector = ":root"): string {
  const body = Object.entries(themeVars(theme))
    .map(([k, v]) => `${k}:${v};`)
    .join("");
  return `${selector}{${body}color-scheme:${theme.mode};}`;
}

/**
 * Thèmes au choix du visiteur : chacun s'applique quand `<html data-qa-theme="id">` est posé. Le
 * sélecteur d'attribut l'emporte sur `:root`, donc sur le thème de l'instance.
 */
export function themeChoiceCss(themes: readonly Theme[]): string {
  return themes.map((t) => themeCss(t, `html[data-qa-theme="${t.id}"]`)).join("");
}
