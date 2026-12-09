/** Crée ou met à jour la base locale (`.pglite-dev/`) avec les migrations livrées par le core. */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { MIGRATIONS_FOLDER } from "@anassasrir/qa-hub-core/migrations";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const dir = path.join(process.env.QA_HUB_DATA_DIR ?? process.cwd(), ".pglite-dev");
mkdirSync(path.dirname(dir), { recursive: true });
const client = new PGlite(dir);
await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
await client.close();
console.log(`Base locale à jour : ${dir}`);
