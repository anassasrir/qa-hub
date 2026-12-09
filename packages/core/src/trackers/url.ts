import { DEFAULT_ISSUE_URL_TEMPLATES, type TrackerConfig } from "../config/trackers";

/**
 * URL d'une issue d'après le modèle du tracker (`issueUrlTemplate` ou le modèle par défaut).
 * Renvoie `null` quand une variable du modèle n'a pas de valeur (ex. `{repo}` sans dépôt),
 * ou pour les trackers sans URL (`internal`, `none`).
 */
export function buildIssueUrl(tracker: TrackerConfig, id: string, projectRepo?: string): string | null {
  if (tracker.type === "none" || tracker.type === "internal") return null;
  const template = tracker.issueUrlTemplate ?? DEFAULT_ISSUE_URL_TEMPLATES[tracker.type];
  const values: Record<string, string | undefined> = {
    baseUrl: "baseUrl" in tracker ? tracker.baseUrl?.replace(/\/+$/, "") : undefined,
    repo: tracker.repo ?? projectRepo,
    projectKey: "projectKey" in tracker ? tracker.projectKey : undefined,
    id: encodeURIComponent(id),
  };
  let missing = false;
  const url = template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (!value) missing = true;
    return value ?? "";
  });
  return missing ? null : url;
}
