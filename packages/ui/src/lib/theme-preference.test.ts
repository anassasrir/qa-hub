import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY, applyThemeChoice, readThemeChoice, subscribeThemeChoice, themeInitScript } from "./theme-preference";

const IDS = ["classic", "dark"];
const root = () => document.documentElement;

afterEach(() => {
  localStorage.clear();
  root().removeAttribute(THEME_ATTRIBUTE);
});

describe("préférence de thème", () => {
  it("mémorise un thème, l'applique, puis revient au thème de l'instance", () => {
    applyThemeChoice("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("dark");
    expect(readThemeChoice(IDS)).toBe("dark");

    applyThemeChoice(null);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(root().hasAttribute(THEME_ATTRIBUTE)).toBe(false);
    expect(readThemeChoice(IDS)).toBeNull();
  });

  it("ignore un thème mémorisé inconnu", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "disparu");
    expect(readThemeChoice(IDS)).toBeNull();
  });

  it("prévient les abonnés à chaque changement", () => {
    const callback = vi.fn();
    const unsubscribe = subscribeThemeChoice(callback);
    applyThemeChoice("dark");
    unsubscribe();
    applyThemeChoice(null);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("le script de démarrage pose un thème connu et ignore les autres", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(themeInitScript(IDS))();
    expect(root().getAttribute(THEME_ATTRIBUTE)).toBe("dark");

    root().removeAttribute(THEME_ATTRIBUTE);
    localStorage.setItem(THEME_STORAGE_KEY, "\"><script>");
    new Function(themeInitScript(IDS))();
    expect(root().hasAttribute(THEME_ATTRIBUTE)).toBe(false);
  });
});
