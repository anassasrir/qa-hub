import { defineConfig } from "vitest/config";

// Le mini-projet de fixtures a ses propres tests : ils ne tournent que via `fixtures:generate`.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
