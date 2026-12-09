/** Lance Playwright et Vitest du workspace avec Node, sans shell ni `pnpm exec`. */
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const playwrightCli = require.resolve("@playwright/test/cli");
const vitestCli = path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs");

/** Les échecs de tests sont voulus dans le mini-projet : seul le rapport compte. */
function node(script: string, args: string[], options: SpawnSyncOptions) {
  const result = spawnSync(process.execPath, [script, ...args], { maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return result;
}

export const runPlaywright = (args: string[], options: SpawnSyncOptions) => node(playwrightCli, ["test", ...args], options);
export const runVitest = (args: string[], options: SpawnSyncOptions) => node(vitestCli, ["run", "--root", ".", ...args], options);
