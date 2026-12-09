import { defineConfig } from "@playwright/test";

// Projet de fixtures : aucun navigateur n'est lancé (les tests n'utilisent pas `page`).
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  retries: 1,
  reporter: [["json", { outputFile: "../playwright.json" }]],
  projects: [{ name: "chromium" }, { name: "Mobile Safari" }],
});
