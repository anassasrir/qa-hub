import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.describe("Panier", () => {
  test("ajoute un article", { tag: "@smoke" }, async () => {
    await test.step("ouvrir le panier", async () => {
      await test.step("charger la page", async () => {});
    });
    expect(1 + 1).toBe(2);
  });

  test("calcule le total", { tag: ["@bug:12", "@regression"] }, async ({}, testInfo) => {
    await test.step("lire le total", async () => {});
    await testInfo.attach("journal", { body: "total affiché : 0,00 €", contentType: "text/plain" });
    const capture = testInfo.outputPath("capture.png");
    writeFileSync(capture, Buffer.from("fausse-capture"));
    await testInfo.attach("capture", { path: capture, contentType: "image/png" });
    expect("Total : 0,00 €").toBe("Total : 42,00 €");
  });

  test("vide le panier @issue:34", async ({}, testInfo) => {
    // Instable : échoue au premier essai, passe au second.
    expect(testInfo.retry).toBe(1);
  });
});

test("accueil s'affiche", async () => {
  expect(true).toBeTruthy();
});

test.skip("paiement par virement", async () => {});
