import { z } from "zod";
import {
  qaHubConfigSchema,
  type ProjectConfig,
  type QaHubConfig,
  type QaHubConfigInput,
} from "./schema";
import type { TrackerConfig } from "./trackers";

export * from "./schema";
export * from "./trackers";
export * from "./themes";

/** Erreur levée quand une configuration est invalide ; le message liste chaque problème. */
export class QaHubConfigError extends Error {
  constructor(readonly issues: z.core.$ZodIssue[]) {
    super(`Configuration qa-hub invalide :\n${z.prettifyError(new z.ZodError(issues))}`);
    this.name = "QaHubConfigError";
  }
}

/** Valide une configuration sans lever d'erreur. */
export function parseConfig(
  input: unknown,
): { success: true; config: QaHubConfig } | { success: false; error: QaHubConfigError } {
  const result = qaHubConfigSchema.safeParse(input);
  return result.success
    ? { success: true, config: result.data }
    : { success: false, error: new QaHubConfigError(result.error.issues) };
}

/**
 * Point d'entrée d'une instance : valide la configuration et applique les valeurs
 * par défaut. Lève `QaHubConfigError` si elle est invalide.
 */
export function defineConfig(input: QaHubConfigInput = {}): QaHubConfig {
  const result = parseConfig(input);
  if (!result.success) throw result.error;
  return result.config;
}

/** Tracker effectif d'un projet : le sien, sinon celui de l'instance. */
export function resolveTracker(config: QaHubConfig, project: ProjectConfig): TrackerConfig {
  return project.tracker ?? config.tracker;
}

/** Nom de la variable d'environnement contenant le secret d'ingestion d'un projet. */
export function ingestSecretEnvName(config: QaHubConfig, project: ProjectConfig): string {
  return (
    project.ingestSecretEnv ??
    `${config.ingest.secretEnvPrefix}${project.slug.toUpperCase().replace(/-/g, "_")}`
  );
}

/** Règles de regroupement d'un projet : les siennes d'abord, puis celles de l'instance. */
export function featureGroupsFor(config: QaHubConfig, project: ProjectConfig) {
  return [...project.featureGroups, ...config.featureGroups];
}
