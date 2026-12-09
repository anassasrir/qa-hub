import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/test/**"],
      // Cliquet : relever ces seuils quand la couverture progresse, ne jamais les baisser.
      thresholds: { statements: 71, branches: 67, functions: 79, lines: 72 },
    },
  },
});
