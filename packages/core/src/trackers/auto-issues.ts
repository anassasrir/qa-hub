import type { GithubTrackerConfig } from "../config/trackers";
import type { issueRepository } from "../db/repositories/issues";
import { issueKey } from "../db/repositories/issues";
import { testCaseKey } from "../db/repositories/runs";
import type { TestStatus } from "../db/schema";
import type { RunPayload } from "../ingest/payload";
import type { IssueTracker } from "./types";

/** Plafond par run : une régression massive ne doit pas inonder le tracker. */
export const MAX_AUTO_ISSUES_PER_RUN = 10;

const FAILED: readonly TestStatus[] = ["failed", "timed_out", "interrupted"];

export interface AutoIssuesReport {
  created: number;
  /** Tests en échec déjà liés à un bug ouvert. */
  alreadyTracked: number;
  /** Tests en échec au-delà du plafond, laissés sans issue. */
  overLimit: number;
  errors: string[];
}

export const emptyAutoIssuesReport = (): AutoIssuesReport => ({ created: 0, alreadyTracked: 0, overLimit: 0, errors: [] });

/** `*` remplace n'importe quelle suite de caractères (ex. `release/*`). */
export function matchesBranch(patterns: readonly string[], branch: string | undefined): boolean {
  if (!patterns.length) return true;
  if (!branch) return false;
  return patterns.some((p) =>
    new RegExp(`^${p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(branch),
  );
}

function issueBody(payload: RunPayload, result: RunPayload["results"][number]): string {
  const error = result.attempts.find((a) => a.errorMessage)?.errorMessage;
  const lines = [
    "Issue créée par qa-hub sur un échec de test.",
    "",
    `- **Test** : ${result.title}`,
    `- **Fichier** : \`${result.file}\``,
    result.browserProject ? `- **Projet de navigateur** : ${result.browserProject}` : null,
    payload.branch ? `- **Branche** : ${payload.branch}` : null,
    payload.commitSha ? `- **Commit** : ${payload.commitSha}` : null,
    payload.runUrl ? `- **Run** : ${payload.runUrl}` : null,
    error ? ["", "```", error.slice(0, 2000), "```"].join("\n") : null,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

/**
 * Crée une issue par test en échec (statuts `failed`, `timed_out`, `interrupted`) quand
 * `autoCreateOnFailure` est actif pour la branche du run et qu'un jeton permet la création. Un test déjà lié à un bug ouvert
 * n'en reçoit pas d'autre. Le lien est enregistré en `manual` : il survit au recalcul des tags.
 * Un échec d'API est rapporté, jamais propagé : l'ingestion du run reste valide.
 */
export async function createIssuesForFailures(params: {
  config: GithubTrackerConfig;
  tracker: IssueTracker;
  issues: ReturnType<typeof issueRepository>;
  projectSlug: string;
  payload: RunPayload;
  testCaseIds: Map<string, number>;
}): Promise<AutoIssuesReport> {
  const { config, tracker, issues, payload } = params;
  const report = emptyAutoIssuesReport();
  const auto = config.autoCreateOnFailure;
  if (!auto.enabled || !tracker.capabilities.create || !tracker.createIssue || !matchesBranch(auto.branches, payload.branch)) {
    return report;
  }

  const failing = new Map<number, RunPayload["results"][number]>();
  for (const r of payload.results) {
    const id = params.testCaseIds.get(testCaseKey(r.file, r.title));
    if (id !== undefined && FAILED.includes(r.status) && !failing.has(id)) failing.set(id, r);
  }

  for (const [testCaseId, result] of failing) {
    const linked = await issues.forTestCase(testCaseId);
    if (linked.some((l) => l.issue.isBug && l.issue.statusCategory !== "done")) {
      report.alreadyTracked++;
      continue;
    }
    if (report.created + report.errors.length >= MAX_AUTO_ISSUES_PER_RUN) {
      report.overLimit++;
      continue;
    }
    try {
      const created = await tracker.createIssue({
        title: `[qa-hub] ${result.title}`.slice(0, 250),
        body: issueBody(payload, result),
        labels: auto.labels,
      });
      const ids = await issues.upsert([{ ...created, projectSlug: params.projectSlug, isBug: true }]);
      await issues.link([
        { testCaseId, issueId: ids.get(issueKey(created.trackerType, created.externalId))!, kind: "bug", source: "manual" },
      ]);
      report.created++;
    } catch (error) {
      report.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return report;
}
