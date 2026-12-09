import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detectCi } from "./ci.js";
import { fitPayload, type ParsedReport, type QualityPayload, type QualityReportPayload, type RunPayload } from "./payload.js";
import { parsePlaywright, type PlaywrightReport } from "./playwright.js";
import { parseAudit, parseCoverage, parseEslint, parseTypecheck, type CoverageSummary } from "./quality.js";
import { postJson, type SendOptions, type SendResult } from "./send.js";
import { parseVitest, type VitestReport } from "./vitest.js";

export interface ReporterOptions {
  /** URL de l'instance qa-hub (ex. https://qa.example.com). */
  url?: string;
  /** Secret d'ingestion du projet ; lu dans l'environnement, jamais en argument. */
  token?: string;
  project?: string;
  environment?: string;
  /** Chemins des rapports ; un rapport absent est simplement ignoré. */
  reports: {
    playwright: string;
    vitest: string;
    coverage: string;
    eslint: string;
    audit: string;
    typecheck: string;
  };
  attachments: "none" | "failures-only" | "all";
  maxAttachmentBytes: number;
  maxPayloadBytes: number;
  /** Écrit les payloads dans ce fichier au lieu de les envoyer. */
  dryRun?: string;
  cwd: string;
  env: Record<string, string | undefined>;
}

export const DEFAULT_REPORTS: ReporterOptions["reports"] = {
  playwright: "test-results/playwright.json",
  vitest: "test-results/vitest.json",
  coverage: "coverage/coverage-summary.json",
  eslint: "test-results/eslint.json",
  audit: "test-results/audit.json",
  typecheck: "test-results/typecheck.txt",
};

export interface ReporterOutcome {
  run?: { payload: RunPayload; result?: SendResult };
  quality?: { payload: QualityPayload; result?: SendResult };
  /** Raison pour laquelle rien n'a été envoyé. */
  skipped?: string;
}

export interface ReporterDeps extends SendOptions {
  log?: (message: string) => void;
  warn?: (message: string) => void;
  now?: () => Date;
}

function readText(file: string, warn: (m: string) => void): string | null {
  if (!existsSync(file)) return null;
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    warn(`lecture impossible de ${file} : ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function readJson<T>(file: string, warn: (m: string) => void): T | null {
  const text = readText(file, warn);
  if (text === null) return null;
  try {
    // `pnpm audit --json` peut précéder le JSON de lignes d'information.
    return JSON.parse(text.slice(Math.max(0, text.search(/[[{]/)))) as T;
  } catch {
    warn(`JSON invalide, ignoré : ${file}`);
    return null;
  }
}

function describe(result: SendResult | undefined): string {
  if (!result) return "non envoyé";
  if (result.status === null) return `échec réseau après ${result.attempts} essai(s) : ${result.error}`;
  const body = typeof result.body === "string" ? result.body.slice(0, 300) : JSON.stringify(result.body);
  return `HTTP ${result.status} ${body}`;
}

/**
 * Lit les rapports présents, construit les payloads et les envoie à qa-hub.
 * Ne lève jamais d'exception : tout problème est journalisé et rapporté dans le résultat.
 */
export async function report(options: ReporterOptions, deps: ReporterDeps = {}): Promise<ReporterOutcome> {
  const log = deps.log ?? ((m: string) => console.info(`[qa-hub] ${m}`));
  const warn = deps.warn ?? ((m: string) => console.warn(`[qa-hub] ${m}`));
  const now = deps.now?.() ?? new Date();
  const outcome: ReporterOutcome = {};

  try {
    if (!options.project) return { skipped: "projet non défini (QA_HUB_PROJECT ou --project)" };
    if (!options.dryRun && (!options.url || !options.token)) {
      return { skipped: "QA_HUB_URL ou QA_HUB_TOKEN non défini : rien n'est envoyé" };
    }

    const resolve = (file: string) => path.resolve(options.cwd, file);
    const ci = detectCi(options.env, now);
    const parsed: ParsedReport[] = [];

    const pw = readJson<PlaywrightReport>(resolve(options.reports.playwright), warn);
    if (pw) {
      parsed.push(parsePlaywright(pw, { cwd: options.cwd, attachments: options.attachments, maxAttachmentBytes: options.maxAttachmentBytes, warn }));
    }
    const vt = readJson<VitestReport>(resolve(options.reports.vitest), warn);
    if (vt) parsed.push(parseVitest(vt, { cwd: options.cwd }));

    if (parsed.length) {
      const starts = parsed.flatMap((p) => (p.startedAt ? [p.startedAt.getTime()] : []));
      const run: RunPayload = {
        schemaVersion: 1,
        project: options.project,
        provider: ci.provider,
        externalRunId: ci.externalRunId,
        ...(ci.runUrl ? { runUrl: ci.runUrl } : {}),
        ...(ci.branch ? { branch: ci.branch } : {}),
        ...(ci.commitSha ? { commitSha: ci.commitSha } : {}),
        ...(options.environment ? { environment: options.environment } : {}),
        source: ci.source,
        startedAt: new Date(starts.length ? Math.min(...starts) : now.getTime()).toISOString(),
        durationMs: Math.max(...parsed.map((p) => p.durationMs)),
        results: parsed.flatMap((p) => p.results),
      };
      const fit = fitPayload(run, options.maxPayloadBytes);
      if (fit.droppedAttachments) warn(`${fit.droppedAttachments} pièce(s) jointe(s) retirée(s) pour respecter la taille maximale`);
      if (fit.droppedSteps) warn("étapes retirées pour respecter la taille maximale");
      outcome.run = { payload: run };
    }

    const reports: QualityReportPayload[] = [];
    const coverage = readJson<CoverageSummary>(resolve(options.reports.coverage), warn);
    const lint = readJson<unknown>(resolve(options.reports.eslint), warn);
    const audit = readJson<unknown>(resolve(options.reports.audit), warn);
    const typecheck = readText(resolve(options.reports.typecheck), warn);
    const candidates: (QualityReportPayload | null)[] = [
      coverage ? parseCoverage(coverage) : null,
      lint !== null ? parseEslint(lint) : null,
      audit !== null ? parseAudit(audit) : null,
      typecheck !== null ? parseTypecheck(typecheck) : null,
    ];
    for (const r of candidates) {
      if (r) reports.push(r);
    }
    if (reports.length) {
      outcome.quality = {
        payload: {
          schemaVersion: 1,
          project: options.project,
          measuredAt: now.toISOString(),
          ...(ci.branch ? { branch: ci.branch } : {}),
          ...(ci.commitSha ? { commitSha: ci.commitSha } : {}),
          reports,
        },
      };
    }

    if (!outcome.run && !outcome.quality) return { skipped: "aucun rapport trouvé" };

    if (options.dryRun) {
      const target = resolve(options.dryRun);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, JSON.stringify({ run: outcome.run?.payload, quality: outcome.quality?.payload }, null, 2));
      log(`essai à blanc : payloads écrits dans ${options.dryRun}`);
      return outcome;
    }

    const base = options.url!.replace(/\/+$/, "");
    if (outcome.run) {
      outcome.run.result = await postJson(`${base}/api/ingest/runs`, options.token!, outcome.run.payload, deps);
      log(`run ${ci.externalRunId} (${outcome.run.payload.results.length} résultats) : ${describe(outcome.run.result)}`);
    }
    if (outcome.quality) {
      outcome.quality.result = await postJson(`${base}/api/ingest/quality`, options.token!, outcome.quality.payload, deps);
      log(`qualité (${outcome.quality.payload.reports.map((r) => r.reportType).join(", ")}) : ${describe(outcome.quality.result)}`);
    }
  } catch (error) {
    warn(`erreur inattendue, ignorée : ${error instanceof Error ? error.message : String(error)}`);
  }
  return outcome;
}

/** Vrai si tout ce qui devait partir a été accepté. */
export function succeeded(outcome: ReporterOutcome): boolean {
  if (outcome.skipped) return false;
  return [outcome.run, outcome.quality].every((part) => !part || !part.result || part.result.ok);
}
