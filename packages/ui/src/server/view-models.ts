import type { QaHubRepositories, RunRow } from "@anassasrir/qa-hub-core/db";
import { inferTestCategory, type RunData, type TestCategory, type TestData, type TestResult } from "../lib/utils";

type RunWithResults = NonNullable<Awaited<ReturnType<QaHubRepositories["runs"]["get"]>>>;
type ResultRow = RunWithResults["results"][number];
type AttemptRow = Awaited<ReturnType<QaHubRepositories["runs"]["resultDetails"]>>[number];

/** Statut affiché : l'interface regroupe `timed_out` et `interrupted` avec les échecs. */
export function displayStatus(status: string): string {
  return status === "timed_out" || status === "interrupted" ? "failed" : status;
}

function categoryOf(group: string | null, file: string, tags: readonly string[]): TestCategory {
  if (group === "visual") return "visual";
  if (group === "components" || group === "component") return "component";
  return inferTestCategory(file, [...tags]);
}

/** URL de service d'une pièce jointe stockée sous `key`. */
export const attachmentUrl = (basePath: string, key: string) =>
  `${basePath}/api/attachments/${key.split("/").map(encodeURIComponent).join("/")}`;

function toResults(attempts: readonly AttemptRow[], basePath: string): TestResult[] {
  return attempts.map((a) => ({
    status: displayStatus(a.status),
    duration: a.durationMs,
    error: a.errorMessage ? { message: a.errorMessage, stack: a.errorStack ?? "" } : null,
    attachments: a.attachments.map((f) => ({
      name: f.name,
      contentType: f.contentType,
      path: attachmentUrl(basePath, f.storageKey),
    })),
    steps: a.steps.map((s) => ({ title: s.title, duration: s.durationMs, ...(s.error ? { error: { message: s.error, stack: "" } } : {}) })),
  }));
}

export function toTestData(r: ResultRow, attempts: readonly AttemptRow[] = [], basePath = ""): TestData {
  return {
    title: r.title,
    suite: r.suite ?? "",
    status: displayStatus(r.status),
    duration: r.durationMs,
    file: r.file,
    project: r.browserProject,
    category: categoryOf(r.category, r.file, r.tags),
    tags: r.tags,
    results: toResults(attempts, basePath),
  };
}

/**
 * Run tel que l'attendent les pages. Sans `attemptsByResult`, les tests n'ont pas de tentatives :
 * elles ne sont chargées que pour le run affiché en détail.
 */
export function toRunData(
  run: RunRow,
  results: readonly ResultRow[],
  attemptsByResult: ReadonlyMap<number, readonly AttemptRow[]> = new Map(),
  basePath = "",
): RunData {
  return {
    id: String(run.id),
    date: run.startedAt.toISOString(),
    project: run.projectSlug,
    ...(run.branch ? { branch: run.branch } : {}),
    ...(run.environment ? { environment: run.environment } : {}),
    ...(run.commitSha ? { commitSha: run.commitSha } : {}),
    ...(run.runUrl ? { runUrl: run.runUrl } : {}),
    stats: {
      total: run.total,
      expected: run.passed,
      unexpected: run.failed,
      skipped: run.skipped,
      flaky: run.flaky,
      duration: run.durationMs,
    },
    tests: results.map((r) => toTestData(r, attemptsByResult.get(r.id), basePath)),
  };
}
