/**
 * Remplit la base locale avec des données fictives et reproductibles : trois semaines de runs pour
 * deux projets, des tests instables, des échecs liés à des bugs, des mesures de qualité.
 *
 *   pnpm seed            ajoute les données (rejouable : les runs sont remplacés, pas dupliqués)
 *   pnpm seed --reset    repart d'une base vide
 *
 * Les données passent par le service d'ingestion, comme celles envoyées par le reporter.
 */
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createRepositories, schema, type QaHubDb } from "@anassasrir/qa-hub-core/db";
import {
  createFileAttachmentStore,
  createIngestService,
  qualityPayloadSchema,
  runPayloadSchema,
} from "@anassasrir/qa-hub-core/ingest";
import { MIGRATIONS_FOLDER } from "@anassasrir/qa-hub-core/migrations";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import config from "../qa-hub.config";

const dataDir = process.env.QA_HUB_DATA_DIR ?? process.cwd();
const dbDir = path.join(dataDir, ".pglite-dev");
const filesDir = path.join(dataDir, ".attachments-dev");

if (process.argv.includes("--reset")) {
  await rm(dbDir, { recursive: true, force: true });
  await rm(filesDir, { recursive: true, force: true });
}

await mkdir(dataDir, { recursive: true });
const client = new PGlite(dbDir);
await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
const db = drizzle({ client, schema }) as unknown as QaHubDb;
const repos = createRepositories(db);
await repos.projects.syncFromConfig(config.projects);
const service = createIngestService({ db, config, env: {}, attachments: createFileAttachmentStore(filesDir) });

/** Générateur pseudo-aléatoire déterministe (mulberry32) : mêmes données à chaque seed. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Capture d'écran fictive : un PNG de 1 × 1 pixel. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

interface TestDef {
  file: string;
  title: string;
  tags?: string[];
  browsers: string[];
  /** Probabilité d'échec à chaque run. */
  failRate?: number;
  /** Instable : échoue puis passe au second essai. */
  flakyRate?: number;
  /** En échec sur les `failingLastRuns` derniers runs (régression en cours). */
  failingLastRuns?: number;
  skipped?: boolean;
  error?: string;
}

const PROJECTS: Record<string, TestDef[]> = {
  demo: [
    { file: "e2e/panier.spec.ts", title: "Panier › ajoute un article", tags: ["@smoke"], browsers: ["chromium", "webkit"] },
    {
      file: "e2e/panier.spec.ts",
      title: "Panier › applique un code promo",
      tags: ["@bug:101"],
      browsers: ["chromium", "webkit"],
      failingLastRuns: 4,
      error: "expect(received).toBe(expected)\n\nExpected: \"45,00 €\"\nReceived: \"50,00 €\"",
    },
    { file: "e2e/panier.spec.ts", title: "Panier › vide le panier", browsers: ["chromium", "webkit"], flakyRate: 0.35 },
    { file: "e2e/paiement.spec.ts", title: "Paiement › carte acceptée", tags: ["@smoke"], browsers: ["chromium"] },
    {
      file: "e2e/paiement.spec.ts",
      title: "Paiement › 3-D Secure",
      browsers: ["chromium"],
      failRate: 0.15,
      error: "Test timeout of 30000ms exceeded.",
    },
    { file: "e2e/paiement.spec.ts", title: "Paiement › virement", browsers: ["chromium"], skipped: true },
    { file: "e2e/compte.spec.ts", title: "Compte › connexion", tags: ["@smoke"], browsers: ["chromium", "webkit"] },
    { file: "e2e/compte.spec.ts", title: "Compte › mot de passe oublié", browsers: ["chromium"], flakyRate: 0.2 },
    { file: "components/bouton.spec.ts", title: "Bouton › état désactivé", browsers: ["chromium"] },
    { file: "src/prix.test.ts", title: "prix › TVA › applique 20 %", browsers: [""] },
    { file: "src/prix.test.ts", title: "prix › arrondit au centime", browsers: [""] },
    { file: "src/stock.test.ts", title: "stock › refuse une quantité négative", browsers: [""], failRate: 0.05 },
  ],
  vitrine: [
    { file: "e2e/accueil.spec.ts", title: "Accueil › s'affiche", tags: ["@smoke"], browsers: ["chromium"] },
    { file: "e2e/contact.spec.ts", title: "Contact › envoie le formulaire", browsers: ["chromium"], flakyRate: 0.25 },
    { file: "e2e/contact.spec.ts", title: "Contact › refuse un e-mail invalide", browsers: ["chromium"] },
    { file: "src/seo.test.ts", title: "seo › balises meta", browsers: [""] },
  ],
};

const DAY = 86_400_000;
const RUNS = 21;
const today = new Date();
today.setUTCHours(6, 0, 0, 0);

function buildRun(project: string, defs: TestDef[], index: number, rand: () => number) {
  const startedAt = new Date(today.getTime() - (RUNS - 1 - index) * DAY);
  const runsLeft = RUNS - 1 - index;
  const environment = project === "demo" ? (index % 3 === 2 ? "production" : "staging") : "production";
  const results = defs.flatMap((def) =>
    def.browsers.map((browser) => {
      const base = { file: def.file, title: def.title, tags: def.tags ?? [], browserProject: browser || undefined };
      const duration = Math.round(300 + rand() * (browser ? 4000 : 40));
      if (def.skipped) return { ...base, status: "skipped", durationMs: 0 };
      const failing = (def.failingLastRuns !== undefined && runsLeft < def.failingLastRuns) || rand() < (def.failRate ?? 0);
      const steps = browser
        ? [
            { title: "ouvrir la page", durationMs: Math.round(duration * 0.3) },
            { title: "remplir le formulaire", depth: 1, durationMs: Math.round(duration * 0.4) },
            { title: "vérifier le résultat", depth: 1, durationMs: Math.round(duration * 0.3) },
          ]
        : [];
      const failedAttempt = (attempt: number) => ({
        attempt,
        status: "failed",
        durationMs: duration,
        errorMessage: def.error ?? "expect(locator).toBeVisible() failed",
        errorStack: `    at ${def.file}:42:7`,
        steps,
        attachments: browser ? [{ name: "screenshot", contentType: "image/png", body: PNG }] : [],
      });
      if (failing) {
        return { ...base, status: "failed", durationMs: duration * 2, retries: 1, attempts: [failedAttempt(0), failedAttempt(1)] };
      }
      if (rand() < (def.flakyRate ?? 0)) {
        return {
          ...base,
          status: "flaky",
          durationMs: duration * 2,
          retries: 1,
          attempts: [failedAttempt(0), { attempt: 1, status: "passed", durationMs: duration, steps }],
        };
      }
      return { ...base, status: "passed", durationMs: duration, attempts: [{ attempt: 0, status: "passed", durationMs: duration, steps }] };
    }),
  );
  return runPayloadSchema.parse({
    project,
    provider: "github",
    externalRunId: `seed-${project}-${index}`,
    runUrl: `https://github.com/acme/${project}/actions/runs/${9000 + index}`,
    branch: "main",
    commitSha: (0xabc000 + index * 7919).toString(16).padStart(7, "0"),
    environment,
    startedAt: startedAt.toISOString(),
    durationMs: results.reduce((sum, r) => sum + r.durationMs, 0),
    results,
  });
}

let runCount = 0;
for (const [project, defs] of Object.entries(PROJECTS)) {
  const rand = random(project.length * 7919);
  for (let i = 0; i < RUNS; i++) {
    await service.ingestRun(buildRun(project, defs, i, rand));
    runCount++;
  }

  // Qualité : une mesure tous les trois jours, en amélioration.
  for (let i = 0; i < 7; i++) {
    const measuredAt = new Date(today.getTime() - (6 - i) * 3 * DAY + 3_600_000);
    await service.ingestQuality(
      qualityPayloadSchema.parse({
        project,
        measuredAt: measuredAt.toISOString(),
        branch: "main",
        reports: [
          {
            reportType: "coverage",
            coveragePct: 61 + i * 2.6,
            details: { lines: 61 + i * 2.6, statements: 60 + i * 2.5, branches: 48 + i * 3, functions: 70 + i * 2 },
          },
          { reportType: "lint", errors: Math.max(0, 4 - i), warnings: 12 - i, details: { topRules: { "no-unused-vars": 6 - Math.floor(i / 2), eqeqeq: 2 } } },
          { reportType: "typecheck", errors: i < 2 ? 1 : 0 },
          { reportType: "audit", vulnCritical: 0, vulnHigh: i < 3 ? 1 : 0, vulnModerate: 2, vulnLow: 3 },
        ],
      }),
    );
  }
}

// Tickets GitHub, tels que la synchronisation du tracker les aurait enregistrés.
const issue = (externalId: string, title: string, statusCategory: "todo" | "in_progress" | "done", createdDaysAgo: number, resolvedDaysAgo?: number) => ({
  trackerType: "github" as const,
  externalId,
  projectSlug: "demo",
  title,
  rawStatus: statusCategory === "done" ? "closed:completed" : statusCategory === "in_progress" ? "in-progress" : "open",
  statusCategory,
  url: `https://github.com/acme/demo/issues/${externalId}`,
  isBug: true,
  createdAt: new Date(today.getTime() - createdDaysAgo * DAY),
  resolvedAt: resolvedDaysAgo === undefined ? null : new Date(today.getTime() - resolvedDaysAgo * DAY),
});
await repos.issues.upsert([
  issue("101", "Le code promo n'est plus appliqué au total", "in_progress", 4),
  issue("87", "Le panier se vide après connexion", "done", 20, 18),
  issue("93", "Timeout du paiement 3-D Secure", "todo", 9),
  issue("78", "Prix arrondi au centime supérieur", "done", 30, 27),
]);

await client.close();
console.log(`Données fictives prêtes : ${runCount} runs, qualité et tickets dans ${dataDir}`);
