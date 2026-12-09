import { describe, expect, it } from "vitest";

describe("prix", () => {
  it("arrondit au centime", () => {
    expect(Math.round(10.456 * 100) / 100).toBe(10.46);
  });

  describe("TVA", () => {
    it("applique 20 % @bug:7", () => {
      expect(100 * 1.2).toBe(121);
    });
    it.todo("gère le taux réduit");
  });

  it.skip("convertit les devises", () => {});
});
