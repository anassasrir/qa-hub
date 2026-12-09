import path from "node:path";
import type { ParsedReport, ResultPayload } from "./payload.js";

/** Forme utile du rapport `--reporter=json` de Vitest (format Jest). */
interface AssertionResult {
  ancestorTitles: string[];
  title: string;
  status: string;
  duration?: number | null;
  failureMessages?: string[];
}
export interface VitestReport {
  startTime?: number;
  testResults?: { name: string; startTime?: number; endTime?: number; assertionResults: AssertionResult[] }[];
}

/**
 * Convertit un rapport Vitest (ou Jest) en résultats qa-hub : un résultat par test, sans projet
 * de navigateur. Le titre est `describe › test` ; les tags éventuels sont lus dans le titre
 * par qa-hub (`@bug:12`).
 */
export function parseVitest(report: VitestReport, options: { cwd: string }): ParsedReport {
  const results: ResultPayload[] = [];
  let end = 0;
  for (const file of report.testResults ?? []) {
    end = Math.max(end, file.endTime ?? 0);
    const relative = path.relative(options.cwd, path.resolve(options.cwd, file.name)).split(path.sep).join("/");
    for (const a of file.assertionResults) {
      const durationMs = Math.round(a.duration ?? 0);
      const failure = (a.failureMessages ?? []).join("\n\n");
      results.push({
        file: relative,
        title: [...a.ancestorTitles, a.title].join(" › "),
        ...(a.ancestorTitles.length ? { suite: a.ancestorTitles.join(" › ") } : {}),
        status: a.status,
        durationMs,
        retries: 0,
        tags: [],
        attempts: [
          {
            attempt: 0,
            status: a.status,
            durationMs,
            ...(failure ? { errorMessage: failure.split("\n")[0], errorStack: failure } : {}),
            steps: [],
            attachments: [],
          },
        ],
      });
    }
  }
  const startedAt = report.startTime ? new Date(report.startTime) : undefined;
  return { startedAt, durationMs: startedAt && end ? Math.max(0, end - startedAt.getTime()) : 0, results };
}
