#!/usr/bin/env node
/**
 * qa-hub-reporter : envoie les rapports de test et de qualité de la CI à une instance qa-hub.
 * Sort toujours avec le code 0, sauf `--strict` : un problème d'envoi ne casse jamais le pipeline.
 */
import { parseArgs } from "node:util";
import { DEFAULT_REPORTS, report, succeeded, type ReporterOptions } from "./report.js";

const HELP = `Usage : qa-hub-reporter [options]

Envoie à qa-hub les rapports présents (les absents sont ignorés) :
  --playwright <fichier>   rapport JSON Playwright       (défaut ${DEFAULT_REPORTS.playwright})
  --vitest <fichier>       rapport JSON Vitest ou Jest    (défaut ${DEFAULT_REPORTS.vitest})
  --coverage <fichier>     coverage-summary.json          (défaut ${DEFAULT_REPORTS.coverage})
  --eslint <fichier>       ESLint --format json           (défaut ${DEFAULT_REPORTS.eslint})
  --audit <fichier>        pnpm/npm audit --json          (défaut ${DEFAULT_REPORTS.audit})
  --typecheck <fichier>    sortie texte de tsc --noEmit   (défaut ${DEFAULT_REPORTS.typecheck})

Options :
  --url <url>              instance qa-hub                (ou QA_HUB_URL)
  --project <slug>         projet dans la config qa-hub   (ou QA_HUB_PROJECT)
  --environment <id>       environnement testé            (ou QA_HUB_ENVIRONMENT)
  --attachments <mode>     none | failures-only | all     (ou QA_HUB_ATTACHMENTS, défaut failures-only)
  --dry-run [fichier]      écrit les payloads au lieu de les envoyer (défaut test-results/qa-hub-payload.json)
  --strict                 code de sortie 1 si l'envoi échoue
  -h, --help

Secret : QA_HUB_TOKEN (jamais en argument, pour ne pas apparaître dans les journaux).
Run : détecté depuis GitHub Actions, GitLab CI ou Azure Pipelines ; QA_HUB_RUN_ID l'impose,
QA_HUB_RUN_SUFFIX distingue plusieurs envois d'un même job (shards).`;

async function main(): Promise<number> {
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      options: {
        url: { type: "string" },
        project: { type: "string" },
        environment: { type: "string" },
        playwright: { type: "string" },
        vitest: { type: "string" },
        coverage: { type: "string" },
        eslint: { type: "string" },
        audit: { type: "string" },
        typecheck: { type: "string" },
        attachments: { type: "string" },
        "dry-run": { type: "string" },
        strict: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
      args: normalizeDryRun(process.argv.slice(2)),
    }));
  } catch (error) {
    console.warn(`[qa-hub] ${error instanceof Error ? error.message : String(error)}\n\n${HELP}`);
    return 0;
  }
  if (values.help) {
    console.info(HELP);
    return 0;
  }

  const env = process.env;
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const attachments = str(values.attachments) ?? env.QA_HUB_ATTACHMENTS ?? "failures-only";
  if (!["none", "failures-only", "all"].includes(attachments)) {
    console.warn(`[qa-hub] --attachments inconnu : ${attachments} (none, failures-only ou all)`);
  }

  const options: ReporterOptions = {
    url: str(values.url) ?? env.QA_HUB_URL,
    token: env.QA_HUB_TOKEN,
    project: str(values.project) ?? env.QA_HUB_PROJECT,
    environment: str(values.environment) ?? env.QA_HUB_ENVIRONMENT,
    reports: {
      playwright: str(values.playwright) ?? DEFAULT_REPORTS.playwright,
      vitest: str(values.vitest) ?? DEFAULT_REPORTS.vitest,
      coverage: str(values.coverage) ?? DEFAULT_REPORTS.coverage,
      eslint: str(values.eslint) ?? DEFAULT_REPORTS.eslint,
      audit: str(values.audit) ?? DEFAULT_REPORTS.audit,
      typecheck: str(values.typecheck) ?? DEFAULT_REPORTS.typecheck,
    },
    attachments: (["none", "failures-only", "all"].includes(attachments) ? attachments : "failures-only") as ReporterOptions["attachments"],
    maxAttachmentBytes: Number(env.QA_HUB_MAX_ATTACHMENT_BYTES ?? 2 * 1024 * 1024),
    // Sous la limite par défaut de l'instance (5 Mio), avec une marge.
    maxPayloadBytes: Number(env.QA_HUB_MAX_PAYLOAD_BYTES ?? 4.5 * 1024 * 1024),
    dryRun: str(values["dry-run"]),
    cwd: process.cwd(),
    env,
  };

  const outcome = await report(options);
  if (outcome.skipped) console.warn(`[qa-hub] ${outcome.skipped}`);
  return values.strict && !succeeded(outcome) ? 1 : 0;
}

/** `--dry-run` sans valeur prend le fichier par défaut. */
function normalizeDryRun(args: string[]): string[] {
  return args.flatMap((arg, i) =>
    arg === "--dry-run" && (args[i + 1] === undefined || args[i + 1]!.startsWith("--"))
      ? ["--dry-run", "test-results/qa-hub-payload.json"]
      : [arg],
  );
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.warn(`[qa-hub] erreur inattendue, ignorée : ${error instanceof Error ? error.message : String(error)}`);
    process.exit(0);
  },
);
