/**
 * Démo locale : lance les tests du mini-projet (vrais Playwright et Vitest, sans navigateur),
 * puis envoie leurs rapports à une instance qa-hub — par défaut le serveur local du core
 * (`pnpm --filter @anassasrir/qa-hub-core dev`).
 *
 *   pnpm --filter @anassasrir/qa-hub-reporter demo            # envoie à http://localhost:4100
 *   pnpm --filter @anassasrir/qa-hub-reporter demo --dry-run  # écrit les payloads, n'envoie rien
 *
 * Variables : QA_HUB_URL, QA_HUB_TOKEN, QA_HUB_PROJECT (défauts : serveur local, dev-secret, demo).
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_REPORTS, report } from "../src/report.js";
import { runPlaywright, runVitest } from "./runners.js";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/project");
const dryRun = process.argv.includes("--dry-run");
mkdirSync(path.join(project, "test-results"), { recursive: true });

console.info("Lancement des tests du mini-projet (des échecs sont attendus)…");
const pw = runPlaywright(["--reporter=json"], { cwd: project, encoding: "utf8" });
writeFileSync(path.join(project, DEFAULT_REPORTS.playwright), pw.stdout);
runVitest(["--reporter=json", `--outputFile=${DEFAULT_REPORTS.vitest}`], { cwd: project, stdio: "ignore" });

// Mesure de qualité réelle : l'audit des dépendances du workspace qa-hub.
console.info("Audit des dépendances du workspace…");
let audit = "";
try {
  audit = execSync("pnpm audit --json", { cwd: project, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
} catch (error) {
  // pnpm audit sort en erreur quand il trouve des vulnérabilités : le JSON reste exploitable.
  audit = (error as { stdout?: string }).stdout ?? "";
}
if (audit) writeFileSync(path.join(project, DEFAULT_REPORTS.audit), audit);

const env = {
  ...process.env,
  QA_HUB_BRANCH: process.env.QA_HUB_BRANCH ?? "main",
};
const outcome = await report({
  url: process.env.QA_HUB_URL ?? "http://localhost:4100",
  token: process.env.QA_HUB_TOKEN ?? "dev-secret",
  project: process.env.QA_HUB_PROJECT ?? "demo",
  reports: DEFAULT_REPORTS,
  attachments: "failures-only",
  maxAttachmentBytes: 2 * 1024 * 1024,
  maxPayloadBytes: 4.5 * 1024 * 1024,
  dryRun: dryRun ? "test-results/qa-hub-payload.json" : undefined,
  cwd: project,
  env,
});
if (outcome.skipped) console.warn(`[qa-hub] ${outcome.skipped}`);
if (dryRun) console.info(`Payloads : ${path.join(project, "test-results/qa-hub-payload.json")}`);
