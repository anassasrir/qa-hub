import { createHash, timingSafeEqual } from "node:crypto";
import type { ProjectConfig, QaHubConfig } from "../config";
import type { QaHubDb } from "../db/client";
import { issueRepository, syncStateRepository, type IssueInput } from "../db/repositories/issues";
import { projectRepository } from "../db/repositories/projects";
import { createTracker, type TrackerRuntime } from "./factory";
import type { IssueTracker, NormalizedIssue } from "./types";

export interface TrackerSyncDeps extends TrackerRuntime {
  db: QaHubDb;
  config: QaHubConfig;
}

export interface TrackerSyncReport {
  source: string;
  projects: string[];
  /** Tickets lus et enregistrés pendant ce passage. */
  synced: number;
  cursor: string | null;
  error?: string;
}

const BATCH = 200;

/** Source de synchronisation : un même dépôt suivi par plusieurs projets n'est lu qu'une fois. */
function sourceOf(tracker: IssueTracker, project: ProjectConfig, config: QaHubConfig) {
  const t = project.tracker ?? config.tracker;
  const repo = "repo" in t ? (t.repo ?? project.repo) : project.repo;
  return `tracker:${tracker.type}:${repo ?? project.slug}`;
}

function toInput(issue: NormalizedIssue, projectSlug: string): IssueInput {
  return {
    trackerType: issue.trackerType,
    externalId: issue.externalId,
    projectSlug,
    title: issue.title,
    rawStatus: issue.rawStatus,
    statusCategory: issue.statusCategory,
    priority: issue.priority,
    url: issue.url,
    isBug: issue.isBug,
    createdAt: issue.createdAt,
    resolvedAt: issue.resolvedAt,
  };
}

/**
 * Synchronise les tickets de tous les trackers lisibles (aujourd'hui GitHub), de façon
 * incrémentale : chaque source reprend à la date de mise à jour du dernier ticket lu.
 * Les tickets d'un dépôt partagé par plusieurs projets sont rattachés au premier déclaré.
 * Une source en erreur n'empêche pas les autres.
 */
export async function syncTrackers(deps: TrackerSyncDeps): Promise<TrackerSyncReport[]> {
  const { db, config } = deps;
  const issues = issueRepository(db);
  const state = syncStateRepository(db);
  await projectRepository(db).syncFromConfig(config.projects);

  const sources = new Map<string, { tracker: IssueTracker; projects: ProjectConfig[] }>();
  for (const project of config.projects) {
    if (project.archived) continue;
    const tracker = createTracker(config, project, deps);
    if (!tracker.capabilities.read || !tracker.listIssues) continue;
    const key = sourceOf(tracker, project, config);
    const entry = sources.get(key);
    if (entry) entry.projects.push(project);
    else sources.set(key, { tracker, projects: [project] });
  }

  const reports: TrackerSyncReport[] = [];
  for (const [source, { tracker, projects }] of sources) {
    const owner = projects[0]!.slug;
    const report: TrackerSyncReport = { source, projects: projects.map((p) => p.slug), synced: 0, cursor: null };
    reports.push(report);
    const previous = await state.get(source);
    let cursor = previous?.cursor ? new Date(previous.cursor) : undefined;
    let batch: IssueInput[] = [];

    const flush = async () => {
      if (!batch.length) return;
      await issues.upsert(batch);
      report.synced += batch.length;
      batch = [];
      // Le curseur n'avance qu'une fois le lot enregistré : une reprise ne perd rien.
      if (cursor) await state.set(source, cursor.toISOString());
    };

    try {
      for await (const issue of tracker.listIssues!(cursor)) {
        batch.push(toInput(issue, owner));
        if (!cursor || issue.updatedAt > cursor) cursor = issue.updatedAt;
        if (batch.length >= BATCH) await flush();
      }
      await flush();
      if (!previous && cursor) await state.set(source, cursor.toISOString());
    } catch (error) {
      await flush().catch(() => undefined);
      report.error = error instanceof Error ? error.message : String(error);
    }
    report.cursor = cursor?.toISOString() ?? previous?.cursor ?? null;
  }
  return reports;
}

/**
 * Route de synchronisation pour un cron (Vercel envoie `Authorization: Bearer $CRON_SECRET`).
 * Sans secret configuré, la route refuse tout : elle n'est jamais ouverte par défaut.
 * Réponses : 200 (toutes les sources à jour), 502 (au moins une source en erreur), 401.
 */
export function createTrackerSyncHandler(deps: TrackerSyncDeps & { cronSecretEnv?: string }) {
  const env = deps.env ?? process.env;
  return async (request: Request): Promise<Response> => {
    const expected = env[deps.cronSecretEnv ?? "CRON_SECRET"];
    const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
    const digest = (s: string) => createHash("sha256").update(s).digest();
    if (!expected || !timingSafeEqual(digest(token), digest(expected))) {
      return Response.json({ ok: false, error: "Non autorisé" }, { status: 401 });
    }
    const sources = await syncTrackers(deps);
    const failed = sources.some((s) => s.error);
    return Response.json({ ok: !failed, sources }, { status: failed ? 502 : 200 });
  };
}
