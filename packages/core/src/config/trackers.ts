import { z } from "zod";

/**
 * Types de trackers d'issues configurables.
 * Seuls `github` (lecture et création) dispose d'un adapter complet ;
 * les autres fonctionnent en mode « liens » (URL et analyse des tags).
 */
export const TRACKER_TYPES = [
  "github",
  "gitlab",
  "jira",
  "linear",
  "azure-boards",
  "trello",
  "asana",
  "clickup",
  "youtrack",
  "shortcut",
  "redmine",
  "mantis",
  "gitea",
  "monday",
  "notion",
  "zendesk",
  "internal",
  "none",
] as const;

export type TrackerType = (typeof TRACKER_TYPES)[number];

/**
 * Modèle d'URL d'une issue par type de tracker.
 * Variables : `{baseUrl}`, `{repo}`, `{projectKey}`, `{id}`.
 */
export const DEFAULT_ISSUE_URL_TEMPLATES: Record<
  Exclude<TrackerType, "internal" | "none">,
  string
> = {
  github: "https://github.com/{repo}/issues/{id}",
  gitlab: "{baseUrl}/{repo}/-/issues/{id}",
  jira: "{baseUrl}/browse/{id}",
  linear: "{baseUrl}/issue/{id}",
  "azure-boards": "{baseUrl}/_workitems/edit/{id}",
  trello: "https://trello.com/c/{id}",
  asana: "https://app.asana.com/0/0/{id}",
  clickup: "https://app.clickup.com/t/{id}",
  youtrack: "{baseUrl}/issue/{id}",
  shortcut: "{baseUrl}/story/{id}",
  redmine: "{baseUrl}/issues/{id}",
  mantis: "{baseUrl}/view.php?id={id}",
  gitea: "{baseUrl}/{repo}/issues/{id}",
  monday: "{baseUrl}/pulses/{id}",
  notion: "https://www.notion.so/{id}",
  zendesk: "{baseUrl}/agent/tickets/{id}",
};

export const STATUS_CATEGORIES = ["todo", "in_progress", "done"] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const envVarName = z
  .string()
  .regex(/^[A-Z_][A-Z0-9_]*$/, "Nom de variable d'environnement attendu (ex. GITHUB_TOKEN)");

const repoRef = z
  .string()
  .regex(/^[\w.-]+(\/[\w.-]+)+$/, "Référence de dépôt attendue (ex. owner/name)");

/** Clés communes à tous les trackers (hors `none`). */
const trackerBase = {
  /** Préfixes de tags qui lient un test à une issue, ex. `@bug:123`. */
  tagPrefixes: z.array(z.string().min(1)).default(["@bug:", "@issue:"]),
  /** Format d'un identifiant d'issue, pour valider les tags (expression régulière). */
  ticketRegex: z.string().optional(),
  /** Correspondance statut brut → catégorie, prioritaire sur le comportement par défaut. */
  statusMapping: z.record(z.string(), z.enum(STATUS_CATEGORIES)).default({}),
  /** Libellés posés sur les issues créées par qa-hub. */
  labels: z.array(z.string()).default([]),
};

/** Clés des trackers sans adapter complet (mode « liens »). */
const linkOnlyBase = {
  ...trackerBase,
  /** URL de l'instance (ex. https://acme.atlassian.net). */
  baseUrl: z.url().optional(),
  /** Surcharge du modèle d'URL d'une issue. */
  issueUrlTemplate: z.string().optional(),
  /** Clé de projet ou de board côté tracker. */
  projectKey: z.string().optional(),
  /** Dépôt côté tracker (GitLab, Gitea). */
  repo: z.string().optional(),
  /** Filtre des bugs dans la syntaxe du tracker (JQL, requête…). */
  bugFilter: z.string().optional(),
  /** Variable d'environnement du jeton d'API, pour un futur adapter de lecture. */
  tokenEnv: envVarName.optional(),
};

const githubTracker = z.object({
  type: z.literal("github"),
  ...trackerBase,
  /** Dépôt des issues ; par défaut, celui du projet. */
  repo: repoRef.optional(),
  tokenEnv: envVarName.default("GITHUB_TOKEN"),
  issueUrlTemplate: z.string().optional(),
  /** Une issue portant l'un de ces libellés est un bug. */
  bugLabels: z.array(z.string()).default(["bug"]),
  /** Une issue ouverte portant l'un de ces libellés est « en cours ». */
  inProgressLabels: z.array(z.string()).default(["in-progress"]),
  /** Création automatique d'une issue quand un test échoue. */
  autoCreateOnFailure: z
    .object({
      enabled: z.boolean().default(false),
      branches: z.array(z.string()).default(["main"]),
      labels: z.array(z.string()).default(["bug", "qa-hub"]),
    })
    .prefault({}),
});

const linkOnly = <T extends LinkOnlyTrackerType>(type: T) =>
  z.object({ type: z.literal(type), ...linkOnlyBase });

const internalTracker = z.object({ type: z.literal("internal"), ...trackerBase });
const noTracker = z.object({ type: z.literal("none") });

export const trackerSchema = z
  .discriminatedUnion("type", [
    githubTracker,
    linkOnly("gitlab"),
    linkOnly("jira"),
    linkOnly("linear"),
    linkOnly("azure-boards"),
    linkOnly("trello"),
    linkOnly("asana"),
    linkOnly("clickup"),
    linkOnly("youtrack"),
    linkOnly("shortcut"),
    linkOnly("redmine"),
    linkOnly("mantis"),
    linkOnly("gitea"),
    linkOnly("monday"),
    linkOnly("notion"),
    linkOnly("zendesk"),
    internalTracker,
    noTracker,
  ])
  .superRefine((tracker, ctx) => {
    if (!isLinkOnlyTracker(tracker)) return;
    const template = tracker.issueUrlTemplate ?? DEFAULT_ISSUE_URL_TEMPLATES[tracker.type];
    if (template.includes("{baseUrl}") && !tracker.baseUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["baseUrl"],
        message: `baseUrl est requis pour le tracker « ${tracker.type} »`,
      });
    }
  });

export type LinkOnlyTrackerType = Exclude<TrackerType, "github" | "internal" | "none">;
export type TrackerConfigInput = z.input<typeof trackerSchema>;
export type TrackerConfig = z.output<typeof trackerSchema>;
export type GithubTrackerConfig = Extract<TrackerConfig, { type: "github" }>;
export type LinkOnlyTrackerConfig = Extract<TrackerConfig, { type: LinkOnlyTrackerType }>;

export function isLinkOnlyTracker(tracker: TrackerConfig): tracker is LinkOnlyTrackerConfig {
  return tracker.type !== "github" && tracker.type !== "internal" && tracker.type !== "none";
}
