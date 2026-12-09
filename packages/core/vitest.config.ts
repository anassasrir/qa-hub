import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/**/*.test.ts"],
      // Cliquet : relever ces seuils quand la couverture progresse, ne jamais les baisser.
      thresholds: { statements: 96, branches: 90, functions: 93, lines: 97 },
    },
  },
});
