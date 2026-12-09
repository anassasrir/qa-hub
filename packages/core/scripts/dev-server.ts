/**
 * Serveur local pour essayer l'ingestion sans instance Next : `pnpm --filter @anassasrir/qa-hub-core dev`.
 *
 * - Base PGlite persistée dans `.pglite-dev/` (supprimer le dossier pour repartir de zéro).
 * - Config de démonstration : projet `demo`, secret `dev-secret`, tracker GitHub `acme/demo`.
 * - Pièces jointes écrites dans `.attachments-dev/`.
 *
 * Routes :
 *   POST /api/ingest/runs       POST /api/ingest/quality
 *   GET  /api/runs?project=demo GET  /api/runs/:id
 *   GET  /api/quality?project=demo&type=coverage
 *   GET  /api/issues?project=demo
 */
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { Readable } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { defineConfig } from "../src/config";
import { createRepositories, MIGRATIONS_FOLDER, schema, type QaHubDb, type QualityReportType } from "../src/db";
import { createIngestHandlers, type AttachmentStore } from "../src/ingest";

const PORT = Number(process.env.PORT ?? 4100);
const root = process.cwd();

const config = defineConfig({
  branding: { name: "QA Hub (local)" },
  environments: [
    { id: "local", label: "Local" },
    { id: "staging", label: "Recette" },
  ],
  tracker: { type: "github", repo: "acme/demo" },
  featureGroups: [{ id: "visual", title: "Visuel", pathSegments: ["visual"] }],
  projects: [{ slug: "demo", label: "Démo", repo: "acme/demo", defaultEnvironment: "local" }],
});

const client = new PGlite(path.join(root, ".pglite-dev"));
const db = drizzle({ client, schema }) as unknown as QaHubDb;
await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });

const attachmentsDir = path.join(root, ".attachments-dev");
const fileStore: AttachmentStore = {
  async put(key, body) {
    const target = path.join(attachmentsDir, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  },
};

const handlers = createIngestHandlers({
  db,
  config,
  env: { ...process.env, QA_HUB_INGEST_SECRET_DEMO: process.env.QA_HUB_INGEST_SECRET_DEMO ?? "dev-secret" },
  attachments: fileStore,
});
const repos = createRepositories(db);

function toRequest(req: IncomingMessage): Request {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  return new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers,
    body: hasBody ? (Readable.toWeb(req) as ReadableStream) : undefined,
    duplex: "half",
  } as RequestInit);
}

async function send(res: ServerResponse, response: Response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "content-type": "application/json" } });

async function route(req: IncomingMessage): Promise<Response> {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const project = url.searchParams.get("project") ?? "demo";
  if (url.pathname === "/api/ingest/runs") return handlers.runs(toRequest(req));
  if (url.pathname === "/api/ingest/quality") return handlers.quality(toRequest(req));
  if (req.method !== "GET") return json(405, { error: "Méthode non autorisée" });
  if (url.pathname === "/api/runs") {
    return json(200, await repos.runs.list({ projectSlug: project, cursor: url.searchParams.get("cursor"), limit: 20 }));
  }
  const runMatch = url.pathname.match(/^\/api\/runs\/(\d+)$/);
  if (runMatch) {
    const detail = await repos.runs.get(Number(runMatch[1]));
    if (!detail) return json(404, { error: "Run introuvable" });
    const withAttempts = await Promise.all(
      detail.results.map(async (r) => ({ ...r, attempts: await repos.runs.resultDetails(r.id) })),
    );
    return json(200, { run: detail.run, results: withAttempts });
  }
  if (url.pathname === "/api/quality") {
    const type = (url.searchParams.get("type") ?? "coverage") as QualityReportType;
    return json(200, await repos.quality.trend(project, type));
  }
  if (url.pathname === "/api/issues") return json(200, await repos.issues.list({ projectSlug: project }));
  return json(404, { error: "Route inconnue" });
}

createServer((req, res) => {
  route(req)
    .then((response) => send(res, response))
    .catch((error: unknown) => {
      console.error(error);
      void send(res, json(500, { error: String(error) }));
    });
}).listen(PORT, () => {
  console.info(`qa-hub core (local) sur http://localhost:${PORT} — projet « demo », secret « dev-secret »`);
});
