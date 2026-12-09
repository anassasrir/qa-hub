import type { QaHubConfig } from "@anassasrir/qa-hub-core/config";
import { createTracker } from "@anassasrir/qa-hub-core/trackers";
import type { BugIssue, BugsView } from "../lib/bugs";
import type { QaHubRepositories, RunRow } from "@anassasrir/qa-hub-core/db";
import { QUALITY_TYPES, type QualityPoint, type QualityView } from "../lib/quality";
import type { RunData, TestSuite } from "../lib/utils";
import { toRunData } from "./view-models";

/** Fenêtre des indicateurs de bugs (résolus, MTTR). */
export const BUG_METRICS_WINDOW_DAYS = 90;

/** Un cas de test absent de la CI depuis plus longtemps sort du plan de test. */
export const TEST_PLAN_WINDOW_DAYS = 90;

export interface DataLoaderOptions {
  repos: QaHubRepositories;
  config: QaHubConfig;
  /** Préfixe des URL de l'instance (pièces jointes), sans « / » final. */
  basePath?: string;
  /** Variables d'environnement (jetons des trackers), pour connaître leurs capacités. */
  env?: Record<string, string | undefined>;
}

export interface RecentRunsQuery {
  /** Slug d'un projet ; absent : tous les projets actifs de la configuration. */
  project?: string | null;
  environment?: string | null;
  /** Runs par projet ; par défaut `thresholds.trendRuns`. */
  limit?: number;
}

/** Lecture des données des pages, à partir des repositories. */
export function createDataLoaders({ repos, config, basePath = "", env }: DataLoaderOptions) {
  const activeSlugs = () => config.projects.filter((p) => !p.archived).map((p) => p.slug);

  /** Ne garde que les projets connus de la configuration. */
  const projectsFor = (project?: string | null) => {
    const slugs = activeSlugs();
    if (!project || project === "all") return slugs;
    return slugs.includes(project) ? [project] : [];
  };

  async function latestRuns(query: RecentRunsQuery): Promise<RunRow[]> {
    const limit = query.limit ?? config.thresholds.trendRuns;
    const pages = await Promise.all(
      projectsFor(query.project).map((projectSlug) =>
        repos.runs.list({ projectSlug, limit, ...(query.environment ? { environment: query.environment } : {}) }),
      ),
    );
    return pages
      .flatMap((p) => p.items)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || b.id - a.id);
  }

  async function withResults(runs: readonly RunRow[]): Promise<RunData[]> {
    if (!runs.length) return [];
    const results = await repos.runs.results(runs.map((r) => r.id));
    const byRun = new Map<number, typeof results>();
    for (const r of results) {
      const list = byRun.get(r.runId);
      if (list) list.push(r);
      else byRun.set(r.runId, [r]);
    }
    return runs.map((run) => toRunData(run, byRun.get(run.id) ?? [], undefined, basePath));
  }

  const labelOf = (slug: string) => config.projects.find((p) => p.slug === slug)?.label ?? slug;

  return {
    /**
     * Tickets liés aux projets (via les tags des tests ou le tracker), avec les tests concernés.
     * Les indicateurs ne sont calculés que si le tracker du projet est lu par qa-hub.
     */
    async bugs(query: { project?: string | null } = {}): Promise<BugsView[]> {
      const since = new Date(Date.now() - BUG_METRICS_WINDOW_DAYS * 86_400_000);
      return Promise.all(
        projectsFor(query.project).map(async (slug): Promise<BugsView> => {
          const project = config.projects.find((p) => p.slug === slug)!;
          const tracker = createTracker(config, project, env ? { env } : {});
          const canRead = tracker.capabilities.read;
          const [rows, metrics] = await Promise.all([
            repos.issues.list({ projectSlug: slug, limit: 200 }),
            canRead ? repos.issues.bugMetrics(slug, since) : Promise.resolve(null),
          ]);
          const issues = await Promise.all(
            rows.map(async ({ issue, linkedTests }): Promise<BugIssue> => ({
              id: issue.id,
              externalId: issue.externalId,
              title: issue.title,
              url: issue.url,
              statusCategory: issue.statusCategory as BugIssue["statusCategory"],
              rawStatus: issue.rawStatus,
              priority: issue.priority,
              isBug: issue.isBug,
              createdAt: issue.createdAt?.toISOString() ?? null,
              resolvedAt: issue.resolvedAt?.toISOString() ?? null,
              tests: linkedTests > 0
                ? (await repos.issues.testsForIssue(issue.id)).map((t) => ({ file: t.file, title: t.title }))
                : [],
            })),
          );
          return {
            project: { slug, label: project.label },
            trackerType: (project.tracker ?? config.tracker).type,
            canRead,
            metrics: metrics ? { ...metrics, windowDays: BUG_METRICS_WINDOW_DAYS } : null,
            issues,
          };
        }),
      );
    },

    /**
     * Plan de test : cas vus par la CI depuis `TEST_PLAN_WINDOW_DAYS`, regroupés par fichier, avec
     * leurs tags et le statut de leur dernière exécution.
     */
    async testPlan(query: { project?: string | null } = {}): Promise<TestSuite[]> {
      const since = new Date(Date.now() - TEST_PLAN_WINDOW_DAYS * 86_400_000);
      const perProject = await Promise.all(
        projectsFor(query.project).map(async (slug) => ({ slug, cases: await repos.runs.testCases(slug, since) })),
      );
      const suites: TestSuite[] = [];
      for (const { slug, cases } of perProject) {
        const byFile = new Map<string, TestSuite>();
        for (const c of cases) {
          let suite = byFile.get(c.file);
          if (!suite) {
            suite = { id: `${slug}:${c.file}`, title: c.suite || c.file, file: c.file, project: slug, testCases: [], automatedCount: 0 };
            byFile.set(c.file, suite);
          }
          suite.testCases.push({
            id: String(c.id),
            title: c.title,
            steps: [],
            file: c.file,
            automated: true,
            status: c.lastStatus === "skipped" ? "skip" : "run",
            tags: c.tags ?? [],
          });
          suite.automatedCount = (suite.automatedCount ?? 0) + 1;
        }
        suites.push(...byFile.values());
      }
      return suites;
    },

    /**
     * Mesures de qualité de chaque projet (ou d'un seul), de la plus récente à la plus ancienne,
     * limitées à `thresholds.trendRuns` par type.
     */
    async quality(query: { project?: string | null } = {}): Promise<QualityView[]> {
      const limit = config.thresholds.trendRuns;
      return Promise.all(
        projectsFor(query.project).map(async (slug) => {
          const series = await Promise.all(QUALITY_TYPES.map((type) => repos.quality.trend(slug, type, limit)));
          const reports = Object.fromEntries(
            QUALITY_TYPES.map((type, i) => [
              type,
              series[i]!.map(
                (p): QualityPoint => ({
                  measuredAt: p.measuredAt.toISOString(),
                  branch: p.branch,
                  commitSha: p.commitSha,
                  errors: p.errors,
                  warnings: p.warnings,
                  coveragePct: p.coveragePct,
                  vulnCritical: p.vulnCritical,
                  vulnHigh: p.vulnHigh,
                  vulnModerate: p.vulnModerate,
                  vulnLow: p.vulnLow,
                  details: p.details,
                  deltaErrors: p.deltaErrors,
                  deltaWarnings: p.deltaWarnings,
                  deltaCoveragePct: p.deltaCoveragePct,
                  deltaVulnHigh: p.deltaVulnHigh,
                }),
              ),
            ]),
          ) as QualityView["reports"];
          return { project: { slug, label: labelOf(slug) }, reports };
        }),
      );
    },

    /**
     * Derniers runs de chaque projet (ou d'un seul), avec leurs résultats mais sans tentatives,
     * du plus récent au plus ancien.
     */
    async recentRuns(query: RecentRunsQuery = {}): Promise<RunData[]> {
      return withResults(await latestRuns(query));
    },

    /**
     * Un run complet, tentatives, étapes et pièces jointes comprises. Sans identifiant : le
     * dernier run du projet. `null` si le run n'existe pas ou n'appartient pas à un projet actif.
     */
    async runDetails(query: { runId?: string | null; project?: string | null }): Promise<RunData | null> {
      let runId = query.runId && /^\d+$/.test(query.runId) ? Number(query.runId) : null;
      if (runId === null) {
        const [latest] = await latestRuns({ project: query.project ?? null, limit: 1 });
        if (!latest) return null;
        runId = latest.id;
      }
      const found = await repos.runs.get(runId);
      if (!found || !activeSlugs().includes(found.run.projectSlug)) return null;
      const attempts = await repos.runs.attempts(found.results.map((r) => r.id));
      return toRunData(found.run, found.results, attempts, basePath);
    },
  };
}

export type DataLoaders = ReturnType<typeof createDataLoaders>;
