import { and, asc, desc, eq, gte, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { chunk, type QaHubDb } from "../client";
import {
  attachments,
  syncState,
  testAttempts,
  testCases,
  testResults,
  testRuns,
  testSteps,
  type RunSource,
  type TestStatus,
} from "../schema";

export interface StepInput {
  title: string;
  depth?: number;
  durationMs?: number;
  error?: string | null;
}

export interface AttachmentInput {
  name: string;
  contentType: string;
  storageKey: string;
  sizeBytes?: number | null;
}

export interface AttemptInput {
  attempt: number;
  status: TestStatus;
  durationMs?: number;
  errorMessage?: string | null;
  errorStack?: string | null;
  steps?: StepInput[];
  attachments?: AttachmentInput[];
}

export interface ResultInput {
  file: string;
  title: string;
  suite?: string | null;
  category?: string | null;
  browserProject?: string;
  status: TestStatus;
  durationMs?: number;
  retries?: number;
  tags?: string[];
  attempts?: AttemptInput[];
}

/** Un run déjà normalisé (statuts, erreurs sans ANSI, pièces jointes déjà stockées). */
export interface RunInput {
  projectSlug: string;
  provider: string;
  externalRunId: string;
  runUrl?: string | null;
  branch?: string | null;
  commitSha?: string | null;
  environment?: string | null;
  source?: RunSource;
  startedAt: Date;
  durationMs?: number;
  results: ResultInput[];
}

export interface SaveRunOutcome {
  runId: number;
  /** `false` quand le run existait déjà et a été remplacé (ingestion rejouée). */
  created: boolean;
  testCaseIds: Map<string, number>;
}

export type RunRow = typeof testRuns.$inferSelect;

export interface RunFilter {
  projectSlug: string;
  branch?: string;
  environment?: string;
  limit?: number;
  /** Curseur opaque renvoyé par la page précédente. */
  cursor?: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

const FAILED: readonly TestStatus[] = ["failed", "timed_out", "interrupted"];

/** Clé d'un cas de test dans un run : fichier et titre. */
export const testCaseKey = (file: string, title: string) => `${file}\u0000${title}`;

export function encodeRunCursor(row: Pick<RunRow, "startedAt" | "id">): string {
  return Buffer.from(`${row.startedAt.toISOString()}|${row.id}`).toString("base64url");
}

export function decodeRunCursor(cursor: string): { startedAt: Date; id: number } {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const startedAt = new Date(iso ?? "");
  const n = Number(id);
  if (Number.isNaN(startedAt.getTime()) || !Number.isInteger(n)) throw new Error("Curseur de pagination invalide");
  return { startedAt, id: n };
}

function totals(results: readonly ResultInput[]) {
  const count = (pred: (s: TestStatus) => boolean) => results.filter((r) => pred(r.status)).length;
  return {
    total: results.length,
    passed: count((s) => s === "passed"),
    failed: count((s) => FAILED.includes(s)),
    flaky: count((s) => s === "flaky"),
    skipped: count((s) => s === "skipped"),
  };
}

function assertUniqueResults(results: readonly ResultInput[]) {
  const seen = new Set<string>();
  for (const r of results) {
    const key = `${testCaseKey(r.file, r.title)}\u0000${r.browserProject ?? ""}`;
    if (seen.has(key)) {
      throw new Error(`Résultat en double dans le run : ${r.file} › ${r.title} (${r.browserProject || "sans projet"})`);
    }
    seen.add(key);
  }
}

export function runRepository(db: QaHubDb) {
  return {
    /**
     * Enregistre un run de façon idempotente, en une transaction : upsert du run (clé naturelle),
     * upsert des cas de test, puis suppression et réinsertion de tous ses résultats. Rejouer le
     * même run laisse la base dans le même état.
     */
    async save(input: RunInput): Promise<SaveRunOutcome> {
      assertUniqueResults(input.results);
      const counts = totals(input.results);
      const fields = {
        runUrl: input.runUrl ?? null,
        branch: input.branch ?? null,
        commitSha: input.commitSha ?? null,
        environment: input.environment ?? null,
        source: input.source ?? "ci",
        startedAt: input.startedAt,
        durationMs: input.durationMs ?? 0,
        ...counts,
      };

      return db.transaction(async (tx) => {
        const [run] = await tx
          .insert(testRuns)
          .values({
            projectSlug: input.projectSlug,
            provider: input.provider,
            externalRunId: input.externalRunId,
            ...fields,
          })
          .onConflictDoUpdate({
            target: [testRuns.projectSlug, testRuns.provider, testRuns.externalRunId],
            set: { ...fields, ingestedAt: new Date() },
          })
          .returning({ id: testRuns.id, created: sql<boolean>`(xmax = 0)` });
        if (!run) throw new Error("Échec de l'enregistrement du run");

        // Cas de test : un par (fichier, titre), même s'il tourne sur plusieurs navigateurs.
        const cases = new Map<string, ResultInput>();
        for (const r of input.results) cases.set(testCaseKey(r.file, r.title), r);
        const testCaseIds = new Map<string, number>();
        for (const part of chunk([...cases.values()])) {
          const rows = await tx
            .insert(testCases)
            .values(
              part.map((r) => ({
                projectSlug: input.projectSlug,
                file: r.file,
                title: r.title,
                suite: r.suite ?? null,
                category: r.category ?? null,
                firstSeenAt: input.startedAt,
                lastSeenAt: input.startedAt,
              })),
            )
            .onConflictDoUpdate({
              target: [testCases.projectSlug, testCases.file, testCases.title],
              set: {
                suite: sql`coalesce(excluded.suite, ${testCases.suite})`,
                category: sql`coalesce(excluded.category, ${testCases.category})`,
                firstSeenAt: sql`least(${testCases.firstSeenAt}, excluded.first_seen_at)`,
                lastSeenAt: sql`greatest(${testCases.lastSeenAt}, excluded.last_seen_at)`,
              },
            })
            .returning({ id: testCases.id, file: testCases.file, title: testCases.title });
          for (const row of rows) testCaseIds.set(testCaseKey(row.file, row.title), row.id);
        }

        // Les tentatives, étapes et pièces jointes partent en cascade.
        await tx.delete(testResults).where(eq(testResults.runId, run.id));

        const resultIds = new Map<string, number>();
        const resultKey = (testCaseId: number, browserProject: string) => `${testCaseId}\u0000${browserProject}`;
        for (const part of chunk(input.results)) {
          const rows = await tx
            .insert(testResults)
            .values(
              part.map((r) => ({
                runId: run.id,
                testCaseId: testCaseIds.get(testCaseKey(r.file, r.title))!,
                browserProject: r.browserProject ?? "",
                status: r.status,
                durationMs: r.durationMs ?? 0,
                retries: r.retries ?? 0,
                tags: r.tags ?? [],
              })),
            )
            .returning({ id: testResults.id, testCaseId: testResults.testCaseId, browserProject: testResults.browserProject });
          for (const row of rows) resultIds.set(resultKey(row.testCaseId, row.browserProject), row.id);
        }

        const attempts = input.results.flatMap((r) => {
          const resultId = resultIds.get(resultKey(testCaseIds.get(testCaseKey(r.file, r.title))!, r.browserProject ?? ""))!;
          return (r.attempts ?? []).map((a) => ({ resultId, a }));
        });
        for (const part of chunk(attempts)) {
          const rows = await tx
            .insert(testAttempts)
            .values(
              part.map(({ resultId, a }) => ({
                resultId,
                attempt: a.attempt,
                status: a.status,
                durationMs: a.durationMs ?? 0,
                errorMessage: a.errorMessage ?? null,
                errorStack: a.errorStack ?? null,
              })),
            )
            .returning({ id: testAttempts.id, resultId: testAttempts.resultId, attempt: testAttempts.attempt });
          const byKey = new Map(rows.map((row) => [`${row.resultId}:${row.attempt}`, row.id]));
          const steps = part.flatMap(({ resultId, a }) =>
            (a.steps ?? []).map((s, position) => ({
              attemptId: byKey.get(`${resultId}:${a.attempt}`)!,
              position,
              depth: s.depth ?? 0,
              title: s.title,
              durationMs: s.durationMs ?? 0,
              error: s.error ?? null,
            })),
          );
          for (const p of chunk(steps)) await tx.insert(testSteps).values(p);
          const files = part.flatMap(({ resultId, a }) =>
            (a.attachments ?? []).map((f) => ({
              attemptId: byKey.get(`${resultId}:${a.attempt}`)!,
              name: f.name,
              contentType: f.contentType,
              storageKey: f.storageKey,
              sizeBytes: f.sizeBytes ?? null,
            })),
          );
          for (const p of chunk(files)) await tx.insert(attachments).values(p);
        }

        const source = `ingest:${input.projectSlug}`;
        await tx
          .insert(syncState)
          .values({ source, cursor: input.externalRunId, lastSyncedAt: new Date() })
          .onConflictDoUpdate({ target: syncState.source, set: { cursor: input.externalRunId, lastSyncedAt: new Date() } });

        return { runId: run.id, created: run.created, testCaseIds };
      });
    },

    /** Runs d'un projet, du plus récent au plus ancien, paginés par curseur (started_at, id). */
    async list(filter: RunFilter): Promise<Page<RunRow>> {
      const limit = Math.min(Math.max(filter.limit ?? 20, 1), 200);
      const where: SQL[] = [eq(testRuns.projectSlug, filter.projectSlug)];
      if (filter.branch) where.push(eq(testRuns.branch, filter.branch));
      if (filter.environment) where.push(eq(testRuns.environment, filter.environment));
      if (filter.cursor) {
        const c = decodeRunCursor(filter.cursor);
        where.push(
          or(lt(testRuns.startedAt, c.startedAt), and(eq(testRuns.startedAt, c.startedAt), lt(testRuns.id, c.id)))!,
        );
      }
      const rows = await db
        .select()
        .from(testRuns)
        .where(and(...where))
        .orderBy(desc(testRuns.startedAt), desc(testRuns.id))
        .limit(limit + 1);
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return { items, nextCursor: rows.length > limit && last ? encodeRunCursor(last) : null };
    },

    /** Un run et ses résultats (sans tentatives : elles se chargent au clic). */
    async get(runId: number) {
      const [run] = await db.select().from(testRuns).where(eq(testRuns.id, runId));
      if (!run) return null;
      return { run, results: await this.results([runId]) };
    },

    /** Résultats de plusieurs runs en une requête, triés par run puis fichier, titre et navigateur. */
    async results(runIds: readonly number[]) {
      const rows = [];
      for (const ids of chunk(runIds)) {
        rows.push(
          ...(await db
            .select({
              id: testResults.id,
              runId: testResults.runId,
              testCaseId: testResults.testCaseId,
              file: testCases.file,
              title: testCases.title,
              suite: testCases.suite,
              category: testCases.category,
              browserProject: testResults.browserProject,
              status: testResults.status,
              durationMs: testResults.durationMs,
              retries: testResults.retries,
              tags: testResults.tags,
            })
            .from(testResults)
            .innerJoin(testCases, eq(testCases.id, testResults.testCaseId))
            .where(inArray(testResults.runId, ids))
            .orderBy(asc(testResults.runId), asc(testCases.file), asc(testCases.title), asc(testResults.browserProject))),
        );
      }
      return rows;
    },

    /** Tentatives d'un résultat, avec leurs étapes et pièces jointes. */
    async resultDetails(resultId: number) {
      return (await this.attempts([resultId])).get(resultId) ?? [];
    },

    /** Tentatives de plusieurs résultats (étapes et pièces jointes comprises), par résultat. */
    async attempts(resultIds: readonly number[]) {
      const attemptRows = [];
      for (const ids of chunk(resultIds)) {
        attemptRows.push(
          ...(await db
            .select()
            .from(testAttempts)
            .where(inArray(testAttempts.resultId, ids))
            .orderBy(asc(testAttempts.resultId), asc(testAttempts.attempt))),
        );
      }
      const stepRows = [];
      const fileRows = [];
      for (const ids of chunk(attemptRows.map((a) => a.id))) {
        const [steps, files] = await Promise.all([
          db.select().from(testSteps).where(inArray(testSteps.attemptId, ids)).orderBy(asc(testSteps.attemptId), asc(testSteps.position)),
          db.select().from(attachments).where(inArray(attachments.attemptId, ids)).orderBy(asc(attachments.id)),
        ]);
        stepRows.push(...steps);
        fileRows.push(...files);
      }
      const byResult = new Map<number, (typeof attemptRows[number] & { steps: typeof stepRows; attachments: typeof fileRows })[]>();
      for (const a of attemptRows) {
        const list = byResult.get(a.resultId) ?? [];
        list.push({ ...a, steps: stepRows.filter((s) => s.attemptId === a.id), attachments: fileRows.filter((f) => f.attemptId === a.id) });
        byResult.set(a.resultId, list);
      }
      return byResult;
    },

    /**
     * Cas de test d'un projet vus depuis `since`, avec leur dernier résultat (tous navigateurs
     * confondus), triés par fichier puis titre : le plan de test tel que la CI l'exécute.
     */
    async testCases(projectSlug: string, since: Date) {
      const latest = db
        .selectDistinctOn([testResults.testCaseId], {
          testCaseId: testResults.testCaseId,
          runId: sql<number>`${testResults.runId}`.as("last_run_id"),
          status: sql<TestStatus>`${testResults.status}`.as("last_status"),
          tags: sql<string[]>`${testResults.tags}`.as("last_tags"),
        })
        .from(testResults)
        .innerJoin(testRuns, eq(testRuns.id, testResults.runId))
        .where(eq(testRuns.projectSlug, projectSlug))
        .orderBy(testResults.testCaseId, desc(testRuns.startedAt), desc(testRuns.id))
        .as("latest");
      return db
        .select({
          id: testCases.id,
          file: testCases.file,
          title: testCases.title,
          suite: testCases.suite,
          category: testCases.category,
          lastSeenAt: testCases.lastSeenAt,
          lastRunId: latest.runId,
          lastStatus: latest.status,
          tags: latest.tags,
        })
        .from(testCases)
        .leftJoin(latest, eq(latest.testCaseId, testCases.id))
        .where(and(eq(testCases.projectSlug, projectSlug), gte(testCases.lastSeenAt, since)))
        .orderBy(asc(testCases.file), asc(testCases.title));
    },

    /** Derniers résultats d'un test, du plus récent au plus ancien. */
    history(testCaseId: number, limit = 20) {
      return db
        .select({
          runId: testRuns.id,
          startedAt: testRuns.startedAt,
          branch: testRuns.branch,
          environment: testRuns.environment,
          browserProject: testResults.browserProject,
          status: testResults.status,
          durationMs: testResults.durationMs,
        })
        .from(testResults)
        .innerJoin(testRuns, eq(testRuns.id, testResults.runId))
        .where(eq(testResults.testCaseId, testCaseId))
        .orderBy(desc(testRuns.startedAt), desc(testRuns.id))
        .limit(limit);
    },

    /**
     * Tests instables sur une fenêtre : marqués `flaky`, ou à la fois passés et en échec.
     * Triés du plus instable au moins instable.
     */
    async flaky(projectSlug: string, since: Date, limit = 50) {
      const flakyCount = sql<number>`count(*) filter (where ${testResults.status} = 'flaky')`.mapWith(Number);
      const failedCount = sql<number>`count(*) filter (where ${inArray(testResults.status, [...FAILED])})`.mapWith(Number);
      const passedCount = sql<number>`count(*) filter (where ${testResults.status} = 'passed')`.mapWith(Number);
      const rows = await db
        .select({
          testCaseId: testCases.id,
          file: testCases.file,
          title: testCases.title,
          executions: sql<number>`count(*)`.mapWith(Number),
          passed: passedCount,
          failed: failedCount,
          flaky: flakyCount,
        })
        .from(testResults)
        .innerJoin(testRuns, eq(testRuns.id, testResults.runId))
        .innerJoin(testCases, eq(testCases.id, testResults.testCaseId))
        .where(and(eq(testRuns.projectSlug, projectSlug), gte(testRuns.startedAt, since)))
        .groupBy(testCases.id, testCases.file, testCases.title)
        .having(sql`${flakyCount} > 0 OR (${passedCount} > 0 AND ${failedCount} > 0)`)
        .orderBy(desc(sql`(${flakyCount} + ${failedCount})::float / count(*)`), asc(testCases.file), asc(testCases.title))
        .limit(limit);
      return rows.map((r) => ({ ...r, rate: (r.flaky + r.failed) / r.executions }));
    },
  };
}
