import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { QaHubDb } from "./client";
import { MIGRATIONS_FOLDER } from "./migrations";
import * as schema from "./schema";

/** Base Postgres en mémoire (PGlite), migrée, pour les tests de contrat. */
export async function createTestDb(): Promise<{ db: QaHubDb; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db: db as unknown as QaHubDb, close: () => client.close() };
}
