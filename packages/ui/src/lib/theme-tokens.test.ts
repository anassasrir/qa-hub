import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES } from "@anassasrir/qa-hub-core/themes";
import { contrast } from "./color";
import { TONED_KEYS, themeChoiceCss, themeCss, themeVars, tones } from "./theme-tokens";

describe.each(THEME_IDS)("thème %s : contrastes AA (UI-02)", (id) => {
  const theme = THEMES[id];

  it.each([900, 700, 600, 500] as const)("texte neutre %s sur la surface", (step) => {
    expect(contrast(theme.neutral[step], theme.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(TONED_KEYS)("texte %s sur la surface et sur son fond teinté", (key) => {
    const t = tones(theme.colors[key], theme);
    expect(contrast(t.strong, theme.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.strong, t.soft)).toBeGreaterThanOrEqual(4.5);
  });

  it("texte des boutons primaires", () => {
    expect(contrast(tones(theme.colors.primary, theme).on, theme.colors.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["passed", "failed", "flaky", "skipped"] as const)("icône ou badge sur la couleur %s", (key) => {
    expect(contrast(tones(theme.colors[key], theme).on, theme.colors[key])).toBeGreaterThanOrEqual(3);
  });
});

describe("variables du thème", () => {
  it("pose les jetons qa-hub et remplace la palette neutre de Tailwind", () => {
    const vars = themeVars(THEMES.dark);
    expect(vars["--qa-passed"]).toBe("#7cc4a8");
    expect(vars["--color-white"]).toBe(THEMES.dark.surface);
    expect(vars["--color-slate-900"]).toBe(THEMES.dark.neutral[900]);
    expect(vars["--qa-failed-strong"]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("produit une feuille pour :root avec le mode de couleur", () => {
    const css = themeCss(THEMES.classic);
    expect(css).toMatch(/^:root\{/);
    expect(css).toContain("--qa-passed:#76b09a;");
    expect(css).toContain("color-scheme:light;");
  });

  it("produit une règle par thème au choix, activée par l'attribut data-qa-theme", () => {
    const css = themeChoiceCss([THEMES.classic, THEMES.dark]);
    expect(css).toContain(`html[data-qa-theme="dark"]{--qa-bg:${THEMES.dark.background};`);
    expect(css).toContain("color-scheme:dark;");
    expect(css).toContain(`html[data-qa-theme="classic"]{`);
  });
});

describe("éléments propres à un mode", () => {
  it("affiche les variantes claires en clair et les variantes sombres en sombre", () => {
    expect(themeVars(THEMES.classic)).toMatchObject({ "--qa-light-only": "inline-block", "--qa-dark-only": "none" });
    expect(themeVars(THEMES.dark)).toMatchObject({ "--qa-light-only": "none", "--qa-dark-only": "inline-block" });
  });
});
