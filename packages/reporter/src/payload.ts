/**
 * Format des payloads d'ingestion qa-hub (version 1). Le reporter n'a aucune dépendance :
 * ces types reflètent `runPayloadSchema` / `qualityPayloadSchema` du core, et un test vérifie
 * que ce que produit le reporter y est bien conforme.
 */

export interface AttachmentPayload {
  name: string;
  contentType: string;
  /** Contenu encodé en base64. */
  body: string;
}

export interface StepPayload {
  title: string;
  depth: number;
  durationMs: number;
  error?: string;
}

export interface AttemptPayload {
  attempt: number;
  status: string;
  durationMs: number;
  errorMessage?: string;
  errorStack?: string;
  steps: StepPayload[];
  attachments: AttachmentPayload[];
}

export interface ResultPayload {
  file: string;
  title: string;
  suite?: string;
  browserProject?: string;
  /** Statut brut (`expected`, `unexpected`, `flaky`, `passed`, `todo`…), normalisé par qa-hub. */
  status: string;
  durationMs: number;
  retries: number;
  tags: string[];
  attempts: AttemptPayload[];
}

export interface RunPayload {
  schemaVersion: 1;
  project: string;
  provider: string;
  externalRunId: string;
  runUrl?: string;
  branch?: string;
  commitSha?: string;
  environment?: string;
  source: "ci" | "local" | "schedule";
  startedAt: string;
  durationMs: number;
  results: ResultPayload[];
}

export interface QualityReportPayload {
  reportType: "coverage" | "lint" | "audit" | "typecheck";
  errors?: number;
  warnings?: number;
  coveragePct?: number;
  vulnCritical?: number;
  vulnHigh?: number;
  vulnModerate?: number;
  vulnLow?: number;
  details?: Record<string, unknown>;
}

export interface QualityPayload {
  schemaVersion: 1;
  project: string;
  measuredAt: string;
  branch?: string;
  commitSha?: string;
  reports: QualityReportPayload[];
}

/** Résultats extraits d'un rapport, avant d'être assemblés en run. */
export interface ParsedReport {
  startedAt?: Date;
  durationMs: number;
  results: ResultPayload[];
}

const byteLength = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

/**
 * Ramène un run sous `maxBytes` (limite de l'instance) en retirant d'abord les pièces jointes,
 * les plus lourdes en premier, puis les étapes. Les résultats eux-mêmes ne sont jamais retirés.
 * Renvoie le nombre d'éléments retirés, pour le journal.
 */
export function fitPayload(run: RunPayload, maxBytes: number): { droppedAttachments: number; droppedSteps: boolean } {
  let droppedAttachments = 0;
  let droppedSteps = false;
  if (byteLength(run) <= maxBytes) return { droppedAttachments, droppedSteps };

  const all = run.results.flatMap((r) => r.attempts.flatMap((a) => a.attachments.map((f) => ({ a, f }))));
  all.sort((x, y) => y.f.body.length - x.f.body.length);
  let size = byteLength(run);
  for (const { a, f } of all) {
    if (size <= maxBytes) break;
    a.attachments = a.attachments.filter((x) => x !== f);
    size -= f.body.length + f.name.length + f.contentType.length + 48;
    droppedAttachments++;
  }
  if (byteLength(run) > maxBytes) {
    for (const r of run.results) for (const a of r.attempts) a.steps = [];
    droppedSteps = true;
  }
  return { droppedAttachments, droppedSteps };
}
