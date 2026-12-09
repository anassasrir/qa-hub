import { and, desc, eq, sql } from "drizzle-orm";
import type { QaHubDb } from "../client";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { qualitySnapshots, type QualityReportType } from "../schema";

export type QualitySnapshotInput = Omit<typeof qualitySnapshots.$inferInsert, "id" | "reportType"> & {
  reportType: QualityReportType;
};

export type QualitySnapshotRow = typeof qualitySnapshots.$inferSelect;

/** Mesure de qualité accompagnée de l'écart avec la mesure précédente (`null` pour la première). */
export interface QualityTrendPoint extends QualitySnapshotRow {
  deltaErrors: number | null;
  deltaWarnings: number | null;
  deltaCoveragePct: number | null;
  deltaVulnHigh: number | null;
}

const toNumber = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Qualité en série temporelle : une mesure par (projet, type, instant). */
export function qualityRepository(db: QaHubDb) {
  return {
    /** Enregistre une mesure ; la rejouer au même instant la remplace. */
    async record(input: QualitySnapshotInput): Promise<number> {
      const { projectSlug, reportType, measuredAt, ...rest } = input;
      const [row] = await db
        .insert(qualitySnapshots)
        .values(input)
        .onConflictDoUpdate({
          target: [qualitySnapshots.projectSlug, qualitySnapshots.reportType, qualitySnapshots.measuredAt],
          set: {
            branch: rest.branch ?? null,
            commitSha: rest.commitSha ?? null,
            errors: rest.errors ?? null,
            warnings: rest.warnings ?? null,
            coveragePct: rest.coveragePct ?? null,
            vulnCritical: rest.vulnCritical ?? null,
            vulnHigh: rest.vulnHigh ?? null,
            vulnModerate: rest.vulnModerate ?? null,
            vulnLow: rest.vulnLow ?? null,
            details: rest.details ?? null,
          },
        })
        .returning({ id: qualitySnapshots.id });
      if (!row) throw new Error(`Échec de l'enregistrement de la mesure ${reportType} de ${projectSlug} (${measuredAt.toISOString()})`);
      return row.id;
    },

    /** Dernières mesures, de la plus récente à la plus ancienne, avec l'écart calculé par `LAG()`. */
    async trend(projectSlug: string, reportType: QualityReportType, limit = 20): Promise<QualityTrendPoint[]> {
      const q = qualitySnapshots;
      const lagDelta = (col: AnyPgColumn, alias: string) =>
        sql<string | number | null>`${col} - lag(${col}) over (order by ${q.measuredAt})`.as(alias);
      const windowed = db
        .select({
          id: q.id,
          deltaErrors: lagDelta(q.errors, "delta_errors"),
          deltaWarnings: lagDelta(q.warnings, "delta_warnings"),
          deltaCoveragePct: lagDelta(q.coveragePct, "delta_coverage_pct"),
          deltaVulnHigh: lagDelta(q.vulnHigh, "delta_vuln_high"),
        })
        .from(q)
        .where(and(eq(q.projectSlug, projectSlug), eq(q.reportType, reportType)))
        .as("windowed");
      const rows = await db
        .select({
          snapshot: q,
          deltaErrors: windowed.deltaErrors,
          deltaWarnings: windowed.deltaWarnings,
          deltaCoveragePct: windowed.deltaCoveragePct,
          deltaVulnHigh: windowed.deltaVulnHigh,
        })
        .from(q)
        .innerJoin(windowed, eq(windowed.id, q.id))
        .orderBy(desc(q.measuredAt))
        .limit(limit);
      return rows.map(({ snapshot, ...delta }) => ({
        ...snapshot,
        deltaErrors: toNumber(delta.deltaErrors),
        deltaWarnings: toNumber(delta.deltaWarnings),
        deltaCoveragePct: toNumber(delta.deltaCoveragePct),
        deltaVulnHigh: toNumber(delta.deltaVulnHigh),
      }));
    },
  };
}
