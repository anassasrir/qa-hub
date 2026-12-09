import { describe, expect, it } from "vitest";
import { contrast, ensureContrast, mix, parseHex, readableOn, toHex } from "./color";

describe("couleurs", () => {
  it("lit et écrit l'hexadécimal, formes courtes comprises", () => {
    expect(parseHex("#abc")).toEqual([170, 187, 204]);
    expect(toHex(parseHex("#76B09A"))).toBe("#76b09a");
    expect(() => parseHex("rouge")).toThrow();
  });

  it("mélange deux couleurs", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#2563eb", "#ffffff", 0)).toBe("#ffffff");
  });

  it("calcule le contraste WCAG", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#ffffff", "#ffffff")).toBe(1);
  });

  it("assombrit sur fond clair et éclaircit sur fond sombre jusqu'au contraste demandé", () => {
    const onLight = ensureContrast("#76b09a", "#ffffff", 4.5);
    expect(contrast(onLight, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    const onDark = ensureContrast("#1e3a8a", "#0f172a", 4.5);
    expect(contrast(onDark, "#0f172a")).toBeGreaterThanOrEqual(4.5);
    expect(ensureContrast("#000000", "#ffffff", 4.5)).toBe("#000000");
  });

  it("choisit un texte lisible sur un fond", () => {
    expect(readableOn("#1d4ed8")).toBe("#ffffff");
    expect(readableOn("#f0c674")).toBe("#0f172a");
  });
});
