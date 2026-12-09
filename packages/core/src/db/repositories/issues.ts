import { and, asc, count, desc, eq, gte, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import type { StatusCategory, TrackerType } from "../../config";
import { chunk, type QaHubDb } from "../client";
import { issues, syncState, testCases, testIssueLinks, type IssueLinkKind, type IssueLinkSource } from "../schema";

/** Ticket déjà normalisé par un adapter de tracker. */
export interface IssueInput {
  trackerType: TrackerType;
  externalId: string;
  projectSlug?: string | null;
  title?: string | null;
  rawStatus?: string | null;
  statusCategory: StatusCategory;
  priority?: string | null;
  url: string;
  isBug?: boolean;
  createdAt?: Date | null;
  resolvedAt?: Date | null;
}

export interface IssueLinkInput {
  testCaseId: number;
  issueId: number;
  kind?: IssueLinkKind;
  source?: IssueLinkSource;
}

export interface IssueFilter {
  projectSlug?: string;
  statusCategory?: StatusCategory;
  bugsOnly?: boolean;
  limit?: number;
}

export type IssueRow = typeof issues.$inferSelect;

/** Clé d'un ticket : type de tracker et identifiant externe. */
export const issueKey = (trackerType: string, externalId: string) => `${trackerType}\u0000${externalId}`;

export function issueRepository(db: QaHubDb) {
  return {
    /** Crée ou met à jour des tickets ; renvoie leur id par clé (`issueKey`). */
    async upsert(input: readonly IssueInput[]): Promise<Map<string, number>> {
      const ids = new Map<string, number>();
      for (const part of chunk(input)) {
        const rows = await db
          .insert(issues)
          .values(
            part.map((i) => ({
              trackerType: i.trackerType,
              externalId: i.externalId,
              projectSlug: i.projectSlug ?? null,
              title: i.title ?? null,
              rawStatus: i.rawStatus ?? null,
              statusCategory: i.statusCategory,
              priority: i.priority ?? null,
              url: i.url,
              isBug: i.isBug ?? true,
              createdAt: i.createdAt ?? null,
              resolvedAt: i.resolvedAt ?? null,
              syncedAt: new Date(),
            })),
          )
          .onConflictDoUpdate({
            target: [issues.trackerType, issues.externalId],
            set: {
              projectSlug: sql`coalesce(excluded.project_slug, ${issues.projectSlug})`,
              title: sql`coalesce(excluded.title, ${issues.title})`,
              rawStatus: sql`excluded.raw_status`,
              statusCategory: sql`excluded.status_category`,
              priority: sql`excluded.priority`,
              url: sql`excluded.url`,
              isBug: sql`excluded.is_bug`,
              createdAt: sql`coalesce(excluded.created_at, ${issues.createdAt})`,
              resolvedAt: sql`excluded.resolved_at`,
              syncedAt: sql`excluded.synced_at`,
            },
          })
          .returning({ id: issues.id, trackerType: issues.trackerType, externalId: issues.externalId });
        for (const r of rows) ids.set(issueKey(r.trackerType, r.externalId), r.id);
      }
      return ids;
    },

    /**
     * Garantit l'existence de tickets connus seulement par une référence (tag d'un test) :
     * crée ceux qui manquent, sans toucher aux tickets existants (statut, titre restent ceux de
     * la dernière synchronisation du tracker). Renvoie leur id par clé (`issueKey`).
     */
    async ensure(refs: readonly Pick<IssueInput, "trackerType" | "externalId" | "projectSlug" | "url">[]) {
      const ids = new Map<string, number>();
      // Postgres refuse qu'un même INSERT … ON CONFLICT touche deux fois la même ligne.
      const unique = [...new Map(refs.map((r) => [issueKey(r.trackerType, r.externalId), r])).values()];
      for (const part of chunk(unique)) {
        const rows = await db
          .insert(issues)
          .values(
            part.map((r) => ({
              trackerType: r.trackerType,
              externalId: r.externalId,
              projectSlug: r.projectSlug ?? null,
              url: r.url,
            })),
          )
          // Mise à jour neutre : seule façon d'obtenir l'id d'une ligne existante via RETURNING.
          .onConflictDoUpdate({ target: [issues.trackerType, issues.externalId], set: { externalId: sql`${issues.externalId}` } })
          .returning({ id: issues.id, trackerType: issues.trackerType, externalId: issues.externalId });
        for (const r of rows) ids.set(issueKey(r.trackerType, r.externalId), r.id);
      }
      return ids;
    },

    /** Lie des tests à des tickets ; un lien existant est conservé tel quel. */
    async link(links: readonly IssueLinkInput[]) {
      for (const part of chunk(links)) {
        await db
          .insert(testIssueLinks)
          .values(part.map((l) => ({ ...l, kind: l.kind ?? "bug", source: l.source ?? "tag" })))
          .onConflictDoNothing();
      }
    },

    /** Retire les liens issus des tags d'un test (avant de les recalculer) ; les liens manuels restent. */
    async unlinkTagged(testCaseIds: readonly number[]) {
      for (const part of chunk(testCaseIds)) {
        await db
          .delete(testIssueLinks)
          .where(and(inArray(testIssueLinks.testCaseId, part), eq(testIssueLinks.source, "tag")));
      }
    },

    /** Tickets, les plus récents d'abord, avec le nombre de tests liés. */
    list(filter: IssueFilter = {}) {
      const where: SQL[] = [];
      if (filter.projectSlug) where.push(eq(issues.projectSlug, filter.projectSlug));
      if (filter.statusCategory) where.push(eq(issues.statusCategory, filter.statusCategory));
      if (filter.bugsOnly) where.push(eq(issues.isBug, true));
      return db
        .select({ issue: issues, linkedTests: count(testIssueLinks.testCaseId) })
        .from(issues)
        .leftJoin(testIssueLinks, eq(testIssueLinks.issueId, issues.id))
        .where(where.length ? and(...where) : undefined)
        .groupBy(issues.id)
        .orderBy(desc(sql`coalesce(${issues.createdAt}, ${issues.syncedAt})`), desc(issues.id))
        .limit(Math.min(Math.max(filter.limit ?? 100, 1), 500));
    },

    /** Tickets liés à un test. */
    forTestCase(testCaseId: number) {
      return db
        .select({ issue: issues, kind: testIssueLinks.kind, source: testIssueLinks.source })
        .from(testIssueLinks)
        .innerJoin(issues, eq(issues.id, testIssueLinks.issueId))
        .where(eq(testIssueLinks.testCaseId, testCaseId))
        .orderBy(asc(issues.statusCategory), desc(issues.id));
    },

    /** Tests liés à un ticket. */
    testsForIssue(issueId: number) {
      return db
        .select({ testCaseId: testCases.id, file: testCases.file, title: testCases.title, kind: testIssueLinks.kind })
        .from(testIssueLinks)
        .innerJoin(testCases, eq(testCases.id, testIssueLinks.testCaseId))
        .where(eq(testIssueLinks.issueId, issueId))
        .orderBy(asc(testCases.file), asc(testCases.title));
    },

    /**
     * Indicateurs de bugs d'un projet : ouverts, résolus depuis `since`, et MTTR (temps moyen
     * de résolution, en heures) sur ces bugs résolus.
     */
    async bugMetrics(projectSlug: string, since: Date) {
      const base = and(eq(issues.projectSlug, projectSlug), eq(issues.isBug, true));
      const [open] = await db
        .select({ n: count() })
        .from(issues)
        .where(and(base, sql`${issues.statusCategory} <> 'done'`));
      const [resolved] = await db
        .select({
          n: count(),
          mttrHours: sql<number | null>`avg(extract(epoch from (${issues.resolvedAt} - ${issues.createdAt})) / 3600)`.mapWith(
            (v) => (v === null ? null : Number(v)),
          ),
        })
        .from(issues)
        .where(and(base, isNotNull(issues.resolvedAt), isNotNull(issues.createdAt), gte(issues.resolvedAt, since)));
      return { open: open?.n ?? 0, resolved: resolved?.n ?? 0, mttrHours: resolved?.mttrHours ?? null };
    },
  };
}

/** Curseurs de synchronisation (trackers, ingestion) partagés par les tâches planifiées. */
export function syncStateRepository(db: QaHubDb) {
  return {
    async get(source: string) {
      const [row] = await db.select().from(syncState).where(eq(syncState.source, source));
      return row ?? null;
    },
    async set(source: string, cursor: string | null) {
      await db
        .insert(syncState)
        .values({ source, cursor, lastSyncedAt: new Date() })
        .onConflictDoUpdate({ target: syncState.source, set: { cursor, lastSyncedAt: new Date() } });
    },
  };
}
