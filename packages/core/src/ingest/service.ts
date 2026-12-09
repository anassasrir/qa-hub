import { createHash, timingSafeEqual } from "node:crypto";
import { featureGroupsFor, ingestSecretEnvName, resolveTracker, type FeatureGroupRule, type ProjectConfig, type QaHubConfig } from "../config";
import type { QaHubDb } from "../db/client";
import { issueKey, issueRepository } from "../db/repositories/issues";
import { projectRepository } from "../db/repositories/projects";
import { qualityRepository } from "../db/repositories/quality";
import { runRepository, testCaseKey, type AttemptInput, type ResultInput } from "../db/repositories/runs";
import type { TestStatus } from "../db/schema";
import { createIssuesForFailures, emptyAutoIssuesReport, matchesBranch, type AutoIssuesReport } from "../trackers/auto-issues";
import { createTracker } from "../trackers/factory";
import { buildIssueUrl } from "../trackers/url";
import { attachmentKey, type AttachmentStore } from "./attachments";
import type { QualityPayload, RunPayload } from "./payload";
import { parseIssueTags } from "./tags";

export interface IngestDeps {
  db: QaHubDb;
  config: QaHubConfig;
  /** Variables d'environnement où lire les secrets d'ingestion (par défaut `process.env`). */
  env?: Record<string, string | undefined>;
  /** Stockage des pièces jointes ; sans store, elles sont ignorées. */
  attachments?: AttachmentStore;
  /** Client HTTP des trackers (tests, proxy) ; par défaut le `fetch` global. */
  fetch?: typeof fetch;
}

/** Refus métier, traduit en statut HTTP par le handler. */
export class IngestError extends Error {
  constructor(
    readonly status: 401 | 404 | 409 | 422,
    message: string,
  ) {
    super(message);
    this.name = "IngestError";
  }
}

export type IngestRunResult =
  | { ignored: true; reason: string }
  | {
      ignored: false;
      runId: number;
      created: boolean;
      results: number;
      issueLinks: number;
      attachmentsStored: number;
      /** Issues créées sur échec (`autoCreateOnFailure` du tracker GitHub). */
      autoIssues: AutoIssuesReport;
    };

const FAILING: readonly TestStatus[] = ["failed", "flaky", "timed_out", "interrupted"];

/** Comparaison en temps constant, quelle que soit la longueur des secrets. */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Premier groupe dont un segment de dossier du fichier figure dans `pathSegments`. */
function categoryOf(groups: readonly FeatureGroupRule[], file: string): string | null {
  const segments = file.split(/[\\/]/).slice(0, -1);
  return groups.find((g) => g.pathSegments.some((s) => segments.includes(s)))?.id ?? null;
}

export function createIngestService(deps: IngestDeps) {
  const { db, config } = deps;
  const env = deps.env ?? process.env;
  const runs = runRepository(db);
  const quality = qualityRepository(db);
  const issues = issueRepository(db);
  let projectsSynced: Promise<void> | null = null;

  /** La table `projects` reflète la config ; synchronisée une fois par instance du service. */
  function syncProjects() {
    projectsSynced ??= projectRepository(db)
      .syncFromConfig(config.projects)
      .catch((error: unknown) => {
        projectsSynced = null;
        throw error;
      });
    return projectsSynced;
  }

  function projectOrThrow(slug: string): ProjectConfig {
    const project = config.projects.find((p) => p.slug === slug);
    if (!project) throw new IngestError(404, `Projet inconnu : ${slug}`);
    if (project.archived) throw new IngestError(409, `Projet archivé : ${slug}`);
    return project;
  }

  function resolveEnvironment(project: ProjectConfig, environment: string | undefined) {
    const value = environment ?? project.defaultEnvironment;
    const allowed = project.environments.length ? project.environments : config.environments.map((e) => e.id);
    if (value && allowed.length && !allowed.includes(value)) {
      throw new IngestError(422, `Environnement inconnu pour ${project.slug} : ${value} (attendu : ${allowed.join(", ")})`);
    }
    return value;
  }

  async function storeAttachments(payload: RunPayload, project: ProjectConfig) {
    const policy = config.ingest.attachments;
    let stored = 0;
    const results: ResultInput[] = [];
    for (const r of payload.results) {
      const attempts: AttemptInput[] = [];
      for (const a of r.attempts) {
        const keep = deps.attachments && (policy === "all" || (policy === "failures-only" && FAILING.includes(a.status)));
        const files = [];
        if (keep) {
          for (const [index, f] of a.attachments.entries()) {
            const body = Buffer.from(f.body, "base64");
            const key = attachmentKey({
              projectSlug: project.slug,
              provider: payload.provider,
              externalRunId: payload.externalRunId,
              file: r.file,
              title: r.title,
              browserProject: r.browserProject,
              attempt: a.attempt,
              index,
              name: f.name,
            });
            await deps.attachments!.put(key, body, f.contentType);
            files.push({ name: f.name, contentType: f.contentType, storageKey: key, sizeBytes: body.byteLength });
            stored++;
          }
        }
        attempts.push({ ...a, attachments: files });
      }
      results.push({ ...r, attempts });
    }
    return { results, stored };
  }

  return {
    /**
     * Vérifie le jeton `Bearer` d'un projet. Toute erreur (projet inconnu, secret absent ou
     * différent) donne le même refus, pour ne rien révéler de la configuration.
     */
    authorize(projectSlug: string, authorization: string | null | undefined): ProjectConfig {
      const denied = new IngestError(401, "Non autorisé");
      const project = config.projects.find((p) => p.slug === projectSlug);
      const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
      if (!project || !token) throw denied;
      const expected = env[ingestSecretEnvName(config, project)];
      if (!expected || !sameSecret(token, expected)) throw denied;
      return project;
    },

    /** Enregistre un run (idempotent), ses pièces jointes et les liens issus des tags. */
    async ingestRun(payload: RunPayload): Promise<IngestRunResult> {
      const project = projectOrThrow(payload.project);
      if (!matchesBranch(project.allowedBranches, payload.branch)) {
        return { ignored: true, reason: `Branche non suivie : ${payload.branch ?? "(aucune)"}` };
      }
      const environment = resolveEnvironment(project, payload.environment);
      await syncProjects();

      const groups = featureGroupsFor(config, project);
      const { results, stored } = await storeAttachments(payload, project);
      const outcome = await runs.save({
        projectSlug: project.slug,
        provider: payload.provider,
        externalRunId: payload.externalRunId,
        runUrl: payload.runUrl,
        branch: payload.branch,
        commitSha: payload.commitSha,
        environment,
        source: payload.source,
        startedAt: payload.startedAt,
        durationMs: payload.durationMs,
        results: results.map((r) => ({ ...r, category: categoryOf(groups, r.file) })),
      });

      // Liens test ↔ issue, recalculés depuis les tags à chaque ingestion.
      const tracker = resolveTracker(config, project);
      const links: { testCaseId: number; key: string; kind: "bug" | "story" | "epic" }[] = [];
      const refs = [];
      if (tracker.type !== "none" && tracker.type !== "internal") {
        for (const r of payload.results) {
          const testCaseId = outcome.testCaseIds.get(testCaseKey(r.file, r.title))!;
          for (const ref of parseIssueTags(tracker, r.tags, r.title)) {
            const url = buildIssueUrl(tracker, ref.id, project.repo);
            if (!url) continue;
            refs.push({ trackerType: tracker.type, externalId: ref.id, projectSlug: project.slug, url });
            links.push({ testCaseId, key: issueKey(tracker.type, ref.id), kind: ref.kind });
          }
        }
      }
      const issueIds = refs.length ? await issues.ensure(refs) : new Map<string, number>();
      await issues.unlinkTagged([...outcome.testCaseIds.values()]);
      await issues.link(links.map((l) => ({ testCaseId: l.testCaseId, issueId: issueIds.get(l.key)!, kind: l.kind, source: "tag" })));

      const autoIssues =
        tracker.type === "github"
          ? await createIssuesForFailures({
              config: tracker,
              tracker: createTracker(config, project, { env, fetch: deps.fetch }),
              issues,
              projectSlug: project.slug,
              payload,
              testCaseIds: outcome.testCaseIds,
            })
          : emptyAutoIssuesReport();

      return {
        ignored: false,
        runId: outcome.runId,
        created: outcome.created,
        results: payload.results.length,
        issueLinks: new Set(links.map((l) => `${l.testCaseId}:${l.key}`)).size,
        attachmentsStored: stored,
        autoIssues,
      };
    },

    /** Enregistre les mesures de qualité d'un commit (couverture, lint, audit, typecheck). */
    async ingestQuality(payload: QualityPayload) {
      const project = projectOrThrow(payload.project);
      await syncProjects();
      const ids: number[] = [];
      for (const report of payload.reports) {
        ids.push(
          await quality.record({
            ...report,
            projectSlug: project.slug,
            measuredAt: payload.measuredAt,
            branch: payload.branch ?? null,
            commitSha: payload.commitSha ?? null,
          }),
        );
      }
      return { snapshots: ids.length };
    },
  };
}

export type IngestService = ReturnType<typeof createIngestService>;
