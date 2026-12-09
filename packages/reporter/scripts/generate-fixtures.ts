/**
 * Régénère les rapports de référence à partir du mini-projet `fixtures/project` :
 * `pnpm --filter @anassasrir/qa-hub-reporter fixtures:generate`.
 *
 * Les rapports sont produits par les vrais Playwright et Vitest, puis chaque chemin absolu de la
 * machine est remplacé : `/repo/…` pour le mini-projet, `/abs/<nom>` pour le reste (aucun chemin
 * personnel dans le dépôt). Les durées et dates réelles sont conservées : les tests n'en dépendent pas.
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runPlaywright, runVitest } from "./runners.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, "../fixtures");
const project = path.join(fixtures, "project");
const projectPosix = project.split(path.sep).join("/").toLowerCase();

const ABSOLUTE = /[A-Za-z]:[\\/][^"\s,;)]*/g;

/** Chemin absolu de la machine → `/repo/…` (mini-projet) ou `/abs/<nom>` (autre). */
function sanitizeString(value: string): string {
  return value.replace(ABSOLUTE, (match) => {
    const posix = match.split("\\").join("/");
    if (posix.toLowerCase().startsWith(projectPosix)) return `/repo${posix.slice(projectPosix.length)}`;
    return `/abs/${path.posix.basename(posix)}`;
  });
}

function walk(value: unknown): unknown {
  if (typeof value === "string") return sanitizeString(value);
  if (Array.isArray(value)) return value.map(walk);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
  }
  return value;
}

function sanitize(file: string) {
  const target = path.join(fixtures, file);
  const text = JSON.stringify(walk(JSON.parse(readFileSync(target, "utf8"))), null, 2);
  // Dans le texte JSON, un chemin Windows s'écrit `C:\\dossier` ; `m:\u001b` (code couleur) n'en est pas un.
  if (/[A-Za-z]:(\\\\|\/)\w|\/Users\//.test(text)) throw new Error(`Chemin absolu restant dans ${file}`);
  writeFileSync(target, `${text}\n`);
}

runPlaywright(["--config", "playwright.config.ts"], { cwd: project, stdio: "inherit" });
runVitest(["--reporter=json", "--outputFile=../vitest.json"], { cwd: project, stdio: "inherit" });
sanitize("playwright.json");
sanitize("vitest.json");
rmSync(path.join(project, "test-results"), { recursive: true, force: true });
console.info("Rapports régénérés : fixtures/playwright.json, fixtures/vitest.json");
