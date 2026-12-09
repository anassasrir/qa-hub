/**
 * Modèle de données de qa-hub (Postgres, Drizzle) — phase 1.
 *
 * Principes (voir docs/specs/2026-12-09-white-label-core.md) :
 * - identité stable d'un test : (projet, fichier, titre) ;
 * - clé naturelle d'un run : (projet, fournisseur, identifiant externe), un même run CI
 *   pouvant publier pour plusieurs projets d'un monorepo ;
 * - énumérations en `text` + `CHECK`, identifiants en `bigint identity` ;
 * - aucun fichier en base : les pièces jointes ne gardent que leur clé de stockage.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { STATUS_CATEGORIES, TRACKER_TYPES } from "../config/trackers";

export const TEST_STATUSES = ["passed", "failed", "flaky", "skipped", "timed_out", "interrupted"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];

export const RUN_SOURCES = ["ci", "local", "schedule"] as const;
export type RunSource = (typeof RUN_SOURCES)[number];

export const QUALITY_REPORT_TYPES = ["coverage", "lint", "audit", "typecheck"] as const;
export type QualityReportType = (typeof QUALITY_REPORT_TYPES)[number];

export const ISSUE_LINK_KINDS = ["bug", "story", "epic"] as const;
export type IssueLinkKind = (typeof ISSUE_LINK_KINDS)[number];

export const ISSUE_LINK_SOURCES = ["tag", "manual"] as const;
export type IssueLinkSource = (typeof ISSUE_LINK_SOURCES)[number];

/** `CHECK (col IN ('a', 'b'))` pour une liste de valeurs connues. */
function oneOf(column: string, values: readonly string[]) {
  return sql.raw(`${column} IN (${values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ")})`);
}

const id = () => bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const ref = (name: string) => bigint(name, { mode: "number" });
const at = (name: string) => timestamp(name, { withTimezone: true });

/** Projets déclarés dans la config, synchronisés au démarrage de l'instance. */
export const projects = pgTable("projects", {
  slug: text("slug").primaryKey(),
  label: text("label").notNull(),
  repo: text("repo"),
  archivedAt: at("archived_at"),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/** Un test, identifié de façon stable par (projet, fichier, titre). */
export const testCases = pgTable(
  "test_cases",
  {
    id: id(),
    projectSlug: text("project_slug")
      .notNull()
      .references(() => projects.slug, { onDelete: "cascade" }),
    file: text("file").notNull(),
    title: text("title").notNull(),
    suite: text("suite"),
    /** Identifiant du groupe de fonctionnalités (`featureGroups` de la config). */
    category: text("category"),
    firstSeenAt: at("first_seen_at").notNull().defaultNow(),
    lastSeenAt: at("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("test_cases_identity_uq").on(t.projectSlug, t.file, t.title)],
);

/** Une exécution de suite de tests (un job CI, un lancement local…). */
export const testRuns = pgTable(
  "test_runs",
  {
    id: id(),
    projectSlug: text("project_slug")
      .notNull()
      .references(() => projects.slug, { onDelete: "cascade" }),
    /** Fournisseur CI : `github`, `gitlab`, `azure`, `local`… */
    provider: text("provider").notNull(),
    externalRunId: text("external_run_id").notNull(),
    runUrl: text("run_url"),
    branch: text("branch"),
    commitSha: text("commit_sha"),
    environment: text("environment"),
    source: text("source").notNull().default("ci"),
    startedAt: at("started_at").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    total: integer("total").notNull().default(0),
    passed: integer("passed").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    flaky: integer("flaky").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    ingestedAt: at("ingested_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("test_runs_natural_key_uq").on(t.projectSlug, t.provider, t.externalRunId),
    index("test_runs_project_started_idx").on(t.projectSlug, t.startedAt.desc(), t.id.desc()),
    check("test_runs_source_ck", oneOf("source", RUN_SOURCES)),
    check("test_runs_provider_ck", sql`length(provider) > 0`),
  ],
);

/** Résultat d'un test dans un run, par projet de navigateur (chromium, webkit…). */
export const testResults = pgTable(
  "test_results",
  {
    id: id(),
    runId: ref("run_id")
      .notNull()
      .references(() => testRuns.id, { onDelete: "cascade" }),
    testCaseId: ref("test_case_id")
      .notNull()
      .references(() => testCases.id, { onDelete: "cascade" }),
    /** Projet du runner (navigateur, appareil) ; chaîne vide quand il n'y en a pas. */
    browserProject: text("browser_project").notNull().default(""),
    status: text("status").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    retries: integer("retries").notNull().default(0),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [
    uniqueIndex("test_results_run_case_uq").on(t.runId, t.testCaseId, t.browserProject),
    index("test_results_case_run_idx").on(t.testCaseId, t.runId.desc()),
    check("test_results_status_ck", oneOf("status", TEST_STATUSES)),
  ],
);

/** Une tentative d'exécution (la première, puis chaque retry). */
export const testAttempts = pgTable(
  "test_attempts",
  {
    id: id(),
    resultId: ref("result_id")
      .notNull()
      .references(() => testResults.id, { onDelete: "cascade" }),
    attempt: integer("attempt").notNull(),
    status: text("status").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    /** Message d'erreur nettoyé (sans codes ANSI), plafonné à l'ingestion. */
    errorMessage: text("error_message"),
    errorStack: text("error_stack"),
  },
  (t) => [
    uniqueIndex("test_attempts_result_attempt_uq").on(t.resultId, t.attempt),
    check("test_attempts_status_ck", oneOf("status", TEST_STATUSES)),
  ],
);

/** Étapes d'une tentative, à plat avec leur profondeur. */
export const testSteps = pgTable(
  "test_steps",
  {
    id: id(),
    attemptId: ref("attempt_id")
      .notNull()
      .references(() => testAttempts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    depth: integer("depth").notNull().default(0),
    title: text("title").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    error: text("error"),
  },
  (t) => [uniqueIndex("test_steps_attempt_position_uq").on(t.attemptId, t.position)],
);

/** Pièce jointe d'une tentative : seule la clé du stockage objet est gardée. */
export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    attemptId: ref("attempt_id")
      .notNull()
      .references(() => testAttempts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    storageKey: text("storage_key").notNull(),
    sizeBytes: integer("size_bytes"),
  },
  (t) => [index("attachments_attempt_idx").on(t.attemptId)],
);

/** Mesures de qualité en série temporelle (couverture, lint, audit, typecheck). */
export const qualitySnapshots = pgTable(
  "quality_snapshots",
  {
    id: id(),
    projectSlug: text("project_slug")
      .notNull()
      .references(() => projects.slug, { onDelete: "cascade" }),
    reportType: text("report_type").notNull(),
    measuredAt: at("measured_at").notNull(),
    branch: text("branch"),
    commitSha: text("commit_sha"),
    errors: integer("errors"),
    warnings: integer("warnings"),
    coveragePct: numeric("coverage_pct", { precision: 5, scale: 2, mode: "number" }),
    vulnCritical: integer("vuln_critical"),
    vulnHigh: integer("vuln_high"),
    vulnModerate: integer("vuln_moderate"),
    vulnLow: integer("vuln_low"),
    /** Détails propres à l'outil, jamais filtrés ni agrégés. */
    details: jsonb("details").$type<Record<string, unknown>>(),
  },
  (t) => [
    uniqueIndex("quality_snapshots_point_uq").on(t.projectSlug, t.reportType, t.measuredAt),
    check("quality_snapshots_type_ck", oneOf("report_type", QUALITY_REPORT_TYPES)),
    check("quality_snapshots_coverage_ck", sql`coverage_pct IS NULL OR coverage_pct BETWEEN 0 AND 100`),
  ],
);

/** Ticket d'un tracker, normalisé (statut ramené à todo / in_progress / done). */
export const issues = pgTable(
  "issues",
  {
    id: id(),
    trackerType: text("tracker_type").notNull(),
    externalId: text("external_id").notNull(),
    projectSlug: text("project_slug").references(() => projects.slug, { onDelete: "set null" }),
    title: text("title"),
    rawStatus: text("raw_status"),
    statusCategory: text("status_category").notNull().default("todo"),
    priority: text("priority"),
    url: text("url").notNull(),
    isBug: boolean("is_bug").notNull().default(true),
    createdAt: at("created_at"),
    resolvedAt: at("resolved_at"),
    syncedAt: at("synced_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("issues_external_uq").on(t.trackerType, t.externalId),
    index("issues_project_status_idx").on(t.projectSlug, t.statusCategory),
    check("issues_tracker_ck", oneOf("tracker_type", TRACKER_TYPES)),
    check("issues_status_ck", oneOf("status_category", STATUS_CATEGORIES)),
  ],
);

/** Lien entre un test et un ticket, issu d'un tag (`@bug:123`) ou ajouté à la main. */
export const testIssueLinks = pgTable(
  "test_issue_links",
  {
    testCaseId: ref("test_case_id")
      .notNull()
      .references(() => testCases.id, { onDelete: "cascade" }),
    issueId: ref("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("bug"),
    source: text("source").notNull().default("tag"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.testCaseId, t.issueId] }),
    index("test_issue_links_issue_idx").on(t.issueId),
    check("test_issue_links_kind_ck", oneOf("kind", ISSUE_LINK_KINDS)),
    check("test_issue_links_source_ck", oneOf("source", ISSUE_LINK_SOURCES)),
  ],
);

/** Curseur de synchronisation par source (ingestion d'un projet, sync d'un tracker…). */
export const syncState = pgTable("sync_state", {
  source: text("source").primaryKey(),
  cursor: text("cursor"),
  lastSyncedAt: at("last_synced_at").notNull().defaultNow(),
});
