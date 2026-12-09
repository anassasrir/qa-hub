/**
 * Routes d'ingestion au format Request/Response standard : une instance Next les monte telles
 * quelles (`export const POST = handlers.runs`).
 *
 * Réponses : 201 enregistré, 202 ignoré (branche non suivie), 400 JSON invalide, 401 jeton
 * absent ou faux, 404 projet inconnu, 409 projet archivé, 413 trop volumineux, 415 mauvais
 * Content-Type, 422 payload invalide.
 */
import { z } from "zod";
import { qualityPayloadSchema, runPayloadSchema } from "./payload";
import { createIngestService, IngestError, type IngestDeps } from "./service";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const fail = (status: number, error: string, issues?: unknown) => json(status, { ok: false, error, ...(issues ? { issues } : {}) });

/** Lit le corps en refusant au-delà de `max` octets, sans le charger entièrement en mémoire. */
async function readBody(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function createIngestHandlers(deps: IngestDeps) {
  const service = createIngestService(deps);
  const max = deps.config.ingest.maxPayloadBytes;

  async function handle<T extends z.ZodType>(request: Request, schema: T, run: (data: z.output<T>) => Promise<Response>) {
    if (request.method !== "POST") return fail(405, "Méthode non autorisée");
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return fail(415, "Content-Type application/json attendu");
    }
    const raw = await readBody(request, max);
    if (raw === null) return fail(413, `Payload trop volumineux (maximum ${max} octets)`);

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, "JSON invalide");
    }
    const project = (body as { project?: unknown } | null)?.project;
    try {
      // Le secret dépend du projet : on authentifie avant de valider le reste du payload.
      service.authorize(typeof project === "string" ? project : "", request.headers.get("authorization"));
      const parsed = schema.safeParse(body);
      if (!parsed.success) return fail(422, "Payload invalide", z.treeifyError(parsed.error));
      return await run(parsed.data);
    } catch (error) {
      if (error instanceof IngestError) return fail(error.status, error.message);
      throw error;
    }
  }

  return {
    service,
    /** `POST /api/ingest/runs` */
    runs: (request: Request) =>
      handle(request, runPayloadSchema, async (payload) => {
        const result = await service.ingestRun(payload);
        return json(result.ignored ? 202 : 201, { ok: true, ...result });
      }),
    /** `POST /api/ingest/quality` */
    quality: (request: Request) =>
      handle(request, qualityPayloadSchema, async (payload) => json(201, { ok: true, ...(await service.ingestQuality(payload)) })),
  };
}
