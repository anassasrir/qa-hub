import { describe, expect, it } from "vitest";
import { defineConfig } from "./index";
import { NEUTRAL_STEPS, THEME_COLOR_KEYS, THEME_IDS, THEMES, resolveTheme } from "./themes";

describe("thèmes", () => {
  it("le thème classique reprend la palette d'origine de l'interface", () => {
    expect(THEMES.classic.colors).toMatchObject({
      passed: "#76b09a",
      failed: "#933f4d",
      flaky: "#e6b35f",
      skipped: "#a3a3a3",
      empty: "#f3f4f6",
      primary: "#2563eb",
    });
  });

  it("chaque thème définit toutes les couleurs et toute l'échelle neutre", () => {
    for (const id of THEME_IDS) {
      const theme = THEMES[id];
      expect(theme.id).toBe(id);
      for (const key of THEME_COLOR_KEYS) expect(theme.colors[key]).toMatch(/^#[0-9a-f]{6}$/);
      for (const step of NEUTRAL_STEPS) expect(theme.neutral[step]).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("applique les surcharges de l'instance sans modifier le thème de référence", () => {
    const theme = resolveTheme("dark", { primary: "#FF0000" });
    expect(theme.colors.primary).toBe("#ff0000");
    expect(theme.colors.passed).toBe(THEMES.dark.colors.passed);
    expect(THEMES.dark.colors.primary).toBe("#60a5fa");
  });

  it("la configuration choisit un thème connu", () => {
    expect(defineConfig({ branding: { theme: "ocean" } }).branding.theme).toBe("ocean");
    expect(() => defineConfig({ branding: { theme: "neon" as never } })).toThrow();
  });
});
