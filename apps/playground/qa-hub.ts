import "server-only";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { schema, type QaHubDb } from "@anassasrir/qa-hub-core/db";
import { createFileAttachmentStore } from "@anassasrir/qa-hub-core/ingest";
import { createQaHub } from "@anassasrir/qa-hub-ui/server";
import { drizzle } from "drizzle-orm/pglite";
import config from "./qa-hub.config";

/**
 * Instance locale : base PGlite et pièces jointes sur disque, dans le dossier de l'app.
 * `pnpm db:migrate` crée la base ; supprimer `.pglite-dev/` pour repartir de zéro.
 * Une instance hébergée branche ici Neon et Vercel Blob.
 */
const dataDir = process.env.QA_HUB_DATA_DIR ?? process.cwd();

/** Un seul client PGlite par processus, même quand le rechargement à chaud réévalue ce module. */
const globalForDb = globalThis as typeof globalThis & { qaHubPglite?: PGlite };
const client = () => (globalForDb.qaHubPglite ??= new PGlite(path.join(dataDir, ".pglite-dev")));

export const qaHub = createQaHub({
  config,
  db: () => drizzle({ client: client(), schema }) as unknown as QaHubDb,
  attachments: createFileAttachmentStore(path.join(dataDir, ".attachments-dev")),
  env: {
    ...process.env,
    // Secret de démonstration, uniquement hors production.
    ...(process.env.NODE_ENV !== "production" && !process.env.QA_HUB_INGEST_SECRET_DEMO
      ? { QA_HUB_INGEST_SECRET_DEMO: "dev-secret" }
      : {}),
    CRON_SECRET: process.env.CRON_SECRET ?? (process.env.NODE_ENV !== "production" ? "dev-cron" : undefined),
  },
});
