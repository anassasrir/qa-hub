import { resolveTracker, type ProjectConfig, type QaHubConfig } from "../config";
import type { TrackerConfig } from "../config/trackers";
import { createGithubTracker } from "./github";
import type { IssueTracker } from "./types";
import { buildIssueUrl } from "./url";

export interface TrackerRuntime {
  /** Variables d'environnement où lire les jetons (`tokenEnv`). */
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
}

/**
 * Tracker « liens » : construit les URL et laisse lire les tags, sans appel d'API.
 * C'est le mode de tous les types sans adapter complet (Jira, Linear, Trello…), et de `internal`
 * et `none` en attendant la phase 2. Ajouter un adapter revient à fournir `listIssues`.
 */
export function createLinkOnlyTracker(config: TrackerConfig, projectRepo?: string): IssueTracker {
  return {
    type: config.type,
    capabilities: { read: false, create: false, comment: false },
    buildUrl: (id) => buildIssueUrl(config, id, projectRepo),
  };
}

/** Tracker effectif d'un projet, avec l'adapter le plus complet disponible pour son type. */
export function createTracker(config: QaHubConfig, project: ProjectConfig, runtime: TrackerRuntime = {}): IssueTracker {
  const tracker = resolveTracker(config, project);
  const env = runtime.env ?? process.env;
  if (tracker.type === "github") {
    return createGithubTracker(tracker, {
      projectRepo: project.repo,
      token: env[tracker.tokenEnv],
      fetch: runtime.fetch,
    });
  }
  return createLinkOnlyTracker(tracker, project.repo);
}
