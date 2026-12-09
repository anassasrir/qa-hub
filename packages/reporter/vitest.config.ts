import { defineConfig } from "vitest/config";

// Le mini-projet de fixtures a ses propres tests : ils ne tournent que via `fixtures:generate`.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/**/*.test.ts"],
      // Cliquet : relever ces seuils quand la couverture progresse, ne jamais les baisser.
      thresholds: { statements: 84, branches: 65, functions: 78, lines: 87 },
    },
  },
});
