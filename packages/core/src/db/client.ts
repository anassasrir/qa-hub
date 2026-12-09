import { fileURLToPath } from "node:url";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

export type QaHubSchema = typeof schema;

/**
 * Base qa-hub, quel que soit le pilote : Neon (`drizzle-orm/neon-serverless`) en production,
 * PGlite (`drizzle-orm/pglite`) en local et dans les tests. L'instance crée le client ; le core
 * ne dépend d'aucun pilote.
 */
export type QaHubDb = PgDatabase<PgQueryResultHKT, QaHubSchema, ExtractTablesWithRelations<QaHubSchema>>;

/** Dossier des migrations livrées avec le package, à passer au `migrate()` du pilote choisi. */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Découpe une liste pour rester sous la limite de paramètres d'une requête Postgres. */
export function chunk<T>(items: readonly T[], size = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
