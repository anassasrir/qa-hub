import { asc, isNull, notInArray, sql } from "drizzle-orm";
import type { ProjectConfig } from "../../config";
import type { QaHubDb } from "../client";
import { projects } from "../schema";

export type ProjectRow = typeof projects.$inferSelect;

/** Projets : la config est la source de vérité, la table en est le reflet. */
export function projectRepository(db: QaHubDb) {
  return {
    /**
     * Aligne la table sur la config : crée ou met à jour chaque projet, archive ceux marqués
     * `archived` et ceux qui ont disparu de la config. Rien n'est supprimé : l'historique reste.
     */
    async syncFromConfig(configured: readonly Pick<ProjectConfig, "slug" | "label" | "repo" | "archived">[]) {
      await db.transaction(async (tx) => {
        for (const p of configured) {
          const archivedAt = p.archived ? sql`coalesce(${projects.archivedAt}, now())` : null;
          await tx
            .insert(projects)
            .values({ slug: p.slug, label: p.label, repo: p.repo ?? null, archivedAt: p.archived ? new Date() : null })
            .onConflictDoUpdate({
              target: projects.slug,
              set: { label: p.label, repo: p.repo ?? null, archivedAt, updatedAt: new Date() },
            });
        }
        const slugs = configured.map((p) => p.slug);
        const gone = tx.update(projects).set({ archivedAt: new Date(), updatedAt: new Date() });
        await (slugs.length
          ? gone.where(sql`${notInArray(projects.slug, slugs)} AND ${isNull(projects.archivedAt)}`)
          : gone.where(isNull(projects.archivedAt)));
      });
    },

    list(): Promise<ProjectRow[]> {
      return db.select().from(projects).orderBy(asc(projects.slug));
    },
  };
}
