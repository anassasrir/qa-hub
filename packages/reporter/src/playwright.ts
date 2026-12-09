import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { AttachmentPayload, ParsedReport, ResultPayload, StepPayload } from "./payload.js";

/** Forme utile du rapport `--reporter=json` de Playwright. */
interface PwError {
  message?: string;
  stack?: string;
}
interface PwStep {
  title: string;
  duration: number;
  error?: PwError;
  steps?: PwStep[];
}
interface PwAttachment {
  name: string;
  contentType: string;
  path?: string;
  body?: string;
}
interface PwResult {
  retry: number;
  status: string;
  duration: number;
  error?: PwError;
  errors?: PwError[];
  steps?: PwStep[];
  attachments?: PwAttachment[];
}
interface PwTest {
  projectName: string;
  status: string;
  results: PwResult[];
}
interface PwSpec {
  title: string;
  file: string;
  tags?: string[];
  tests: PwTest[];
}
interface PwSuite {
  title: string;
  file: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}
export interface PlaywrightReport {
  config?: { rootDir?: string };
  suites?: PwSuite[];
  stats?: { startTime?: string; duration?: number };
}

export interface PlaywrightOptions {
  /** Racine du dépôt : les chemins de fichiers lui sont rendus relatifs (identité stable). */
  cwd: string;
  /** `failures-only` (défaut) : pièces jointes des tentatives en échec seulement. */
  attachments: "none" | "failures-only" | "all";
  /** Taille maximale d'une pièce jointe lue sur disque. */
  maxAttachmentBytes: number;
  /** Étapes conservées par tentative. */
  maxSteps?: number;
  warn?: (message: string) => void;
}

const PASSING = new Set(["passed", "skipped"]);

function flattenSteps(steps: PwStep[] | undefined, max: number, depth = 0, out: StepPayload[] = []): StepPayload[] {
  for (const step of steps ?? []) {
    if (out.length >= max) break;
    out.push({ title: step.title, depth, durationMs: Math.round(step.duration), ...(step.error?.message ? { error: step.error.message } : {}) });
    flattenSteps(step.steps, max, depth + 1, out);
  }
  return out;
}

function readAttachment(a: PwAttachment, options: PlaywrightOptions): AttachmentPayload | null {
  if (a.body) return { name: a.name, contentType: a.contentType, body: a.body };
  if (!a.path) return null;
  if (!existsSync(a.path)) {
    options.warn?.(`pièce jointe introuvable, ignorée : ${a.path}`);
    return null;
  }
  const size = statSync(a.path).size;
  if (size > options.maxAttachmentBytes) {
    options.warn?.(`pièce jointe trop lourde (${size} octets), ignorée : ${a.name}`);
    return null;
  }
  return { name: a.name, contentType: a.contentType, body: readFileSync(a.path).toString("base64") };
}

/** Les tags Playwright arrivent sans `@` (`smoke`) ; qa-hub les attend avec (`@smoke`). */
const withAt = (tag: string) => (tag.startsWith("@") ? tag : `@${tag}`);

/**
 * Convertit un rapport Playwright en résultats qa-hub : un résultat par (test, projet de
 * navigateur), avec chaque tentative (retries), ses étapes et ses pièces jointes.
 * Le titre est le chemin complet `describe › test` ; le fichier est relatif à la racine du dépôt.
 */
export function parsePlaywright(report: PlaywrightReport, options: PlaywrightOptions): ParsedReport {
  const rootDir = report.config?.rootDir ?? options.cwd;
  const maxSteps = options.maxSteps ?? 200;
  const results: ResultPayload[] = [];

  const visit = (suite: PwSuite, titles: string[]) => {
    for (const spec of suite.specs ?? []) {
      const file = path.relative(options.cwd, path.resolve(rootDir, spec.file)).split(path.sep).join("/");
      for (const test of spec.tests) {
        const attempts = test.results.map((r) => {
          const error = r.error ?? r.errors?.[0];
          const keep = options.attachments === "all" || (options.attachments === "failures-only" && !PASSING.has(r.status));
          return {
            attempt: r.retry,
            status: r.status,
            durationMs: Math.round(r.duration),
            ...(error?.message ? { errorMessage: error.message } : {}),
            ...(error?.stack ? { errorStack: error.stack } : {}),
            steps: flattenSteps(r.steps, maxSteps),
            attachments: keep ? (r.attachments ?? []).map((a) => readAttachment(a, options)).filter((a) => a !== null) : [],
          };
        });
        results.push({
          file,
          title: [...titles, spec.title].join(" › "),
          ...(titles.length ? { suite: titles.join(" › ") } : {}),
          browserProject: test.projectName,
          status: test.status,
          durationMs: attempts.reduce((sum, a) => sum + a.durationMs, 0),
          retries: Math.max(0, test.results.length - 1),
          tags: (spec.tags ?? []).map(withAt),
          attempts,
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child, [...titles, child.title]);
  };
  // Le premier niveau de suites correspond aux fichiers : leur titre n'entre pas dans celui du test.
  for (const fileSuite of report.suites ?? []) visit(fileSuite, []);

  const startedAt = report.stats?.startTime ? new Date(report.stats.startTime) : undefined;
  return { startedAt, durationMs: Math.round(report.stats?.duration ?? 0), results };
}
