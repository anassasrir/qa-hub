/**
 * Contrat des payloads d'ingestion (version 1), envoyés par `qa-hub-reporter` ou tout autre
 * client. La normalisation (statuts, ANSI, navigateurs, pourcentages) se fait à la validation.
 */
import { z } from "zod";
import { QUALITY_REPORT_TYPES, RUN_SOURCES } from "../db/schema";
import { cleanError, normalizeBrowserProject, normalizeStatus, parsePercent } from "./normalize";

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "Identifiant de projet en kebab-case attendu");
const shortText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const duration = z.number().int().nonnegative().max(7 * 24 * 3600 * 1000).default(0);
const timestamp = z.iso.datetime({ offset: true }).transform((v) => new Date(v));

const status = z.string().transform((raw, ctx) => {
  const normalized = normalizeStatus(raw);
  if (!normalized) {
    ctx.addIssue({ code: "custom", message: `Statut inconnu : « ${raw} »` });
    return z.NEVER;
  }
  return normalized;
});

const errorText = z
  .string()
  .nullish()
  .transform((v) => cleanError(v));

export const attachmentPayloadSchema = z.object({
  name: shortText(200),
  contentType: shortText(100),
  /** Contenu encodé en base64. */
  body: z.base64(),
});

export const stepPayloadSchema = z.object({
  title: shortText(1000),
  depth: z.number().int().min(0).max(50).default(0),
  durationMs: duration,
  error: errorText,
});

export const attemptPayloadSchema = z.object({
  attempt: z.number().int().min(0).max(100),
  status,
  durationMs: duration,
  errorMessage: errorText,
  errorStack: errorText,
  steps: z.array(stepPayloadSchema).max(2000).default([]),
  attachments: z.array(attachmentPayloadSchema).max(50).default([]),
});

export const resultPayloadSchema = z.object({
  file: shortText(1000),
  /** Titre complet du test, describe compris (ex. `Panier › ajoute un article`). */
  title: shortText(2000),
  suite: optionalText(1000),
  browserProject: z
    .string()
    .max(200)
    .optional()
    .transform((v) => normalizeBrowserProject(v)),
  status,
  durationMs: duration,
  retries: z.number().int().min(0).max(100).default(0),
  tags: z.array(shortText(200)).max(100).default([]),
  attempts: z.array(attemptPayloadSchema).max(101).default([]),
});

export const runPayloadSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  project: slug,
  /** Fournisseur CI : `github`, `gitlab`, `azure`, `local`… */
  provider: shortText(50).transform((v) => v.toLowerCase()),
  /** Identifiant du run côté CI ; avec le projet et le fournisseur, il forme la clé du run. */
  externalRunId: shortText(200),
  runUrl: z.url().optional(),
  branch: optionalText(300),
  commitSha: optionalText(64),
  environment: optionalText(100),
  source: z.enum(RUN_SOURCES).default("ci"),
  startedAt: timestamp,
  durationMs: duration,
  results: z.array(resultPayloadSchema).max(50_000),
});

const count = z.number().int().nonnegative().optional();

export const qualityReportPayloadSchema = z.object({
  reportType: z.enum(QUALITY_REPORT_TYPES),
  errors: count,
  warnings: count,
  coveragePct: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v, ctx) => {
      if (v === undefined) return undefined;
      const pct = parsePercent(v);
      if (pct === null) {
        ctx.addIssue({ code: "custom", message: `Pourcentage invalide : « ${v} »` });
        return z.NEVER;
      }
      return pct;
    }),
  vulnCritical: count,
  vulnHigh: count,
  vulnModerate: count,
  vulnLow: count,
  details: z.record(z.string(), z.unknown()).optional(),
});

export const qualityPayloadSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  project: slug,
  measuredAt: timestamp,
  branch: optionalText(300),
  commitSha: optionalText(64),
  reports: z
    .array(qualityReportPayloadSchema)
    .min(1)
    .max(QUALITY_REPORT_TYPES.length)
    .refine((r) => new Set(r.map((x) => x.reportType)).size === r.length, "Un seul rapport par type"),
});

export type RunPayloadInput = z.input<typeof runPayloadSchema>;
export type RunPayload = z.output<typeof runPayloadSchema>;
export type QualityPayloadInput = z.input<typeof qualityPayloadSchema>;
export type QualityPayload = z.output<typeof qualityPayloadSchema>;
