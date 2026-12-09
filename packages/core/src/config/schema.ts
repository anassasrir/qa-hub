import { z } from "zod";
import { THEME_IDS } from "./themes";
import { envVarName, trackerSchema } from "./trackers";

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Identifiant en kebab-case attendu (ex. mon-projet)");

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}){1,2}$/, "Couleur hexadécimale attendue (ex. #2563eb)");

const repoRef = z
  .string()
  .regex(/^[\w.-]+(\/[\w.-]+)+$/, "Référence de dépôt attendue (ex. owner/name)");

/** Chemin local (`/logo.svg`) ou URL absolue. */
const assetRef = z.union([z.url(), z.string().startsWith("/")]);

export const brandingSchema = z.object({
  /** Nom affiché dans l'en-tête et le titre des pages. */
  name: z.string().min(1).default("QA Hub"),
  logoUrl: assetRef.optional(),
  faviconUrl: assetRef.optional(),
  locale: z.enum(["fr", "en"]).default("fr"),
  /** Format de date (tokens Unicode, ex. dd/MM/yyyy). */
  dateFormat: z.string().default("dd/MM/yyyy"),
  /** Thème de l'interface (voir `THEMES`). */
  theme: z.enum(THEME_IDS).default("classic"),
  /** Surcharges facultatives des couleurs du thème. */
  colors: z
    .object({
      primary: hexColor.optional(),
      accent: hexColor.optional(),
      passed: hexColor.optional(),
      failed: hexColor.optional(),
      flaky: hexColor.optional(),
      skipped: hexColor.optional(),
      empty: hexColor.optional(),
    })
    .prefault({}),
});

export const environmentSchema = z.object({
  id: slug,
  label: z.string().min(1),
});

/** Règle de regroupement des suites en fonctionnalités (par dossier). */
export const featureGroupSchema = z.object({
  id: slug,
  title: z.string().min(1),
  pathSegments: z.array(z.string().min(1)).min(1),
});

export const projectSchema = z.object({
  slug,
  label: z.string().min(1),
  description: z.string().optional(),
  /** Dépôt de code (ex. owner/name), utilisé pour les liens et le tracker GitHub. */
  repo: repoRef.optional(),
  /** URL de l'application testée. */
  url: z.url().optional(),
  /** Environnements suivis, parmi `environments`. Vide : tous. */
  environments: z.array(slug).default([]),
  defaultEnvironment: slug.optional(),
  /** Branches dont les runs sont conservés. Vide : toutes. */
  allowedBranches: z.array(z.string()).default([]),
  /** Tracker propre au projet ; par défaut, celui de l'instance. */
  tracker: trackerSchema.optional(),
  /** Regroupements de suites propres au projet, en plus des groupes génériques. */
  featureGroups: z.array(featureGroupSchema).default([]),
  /** Variable d'environnement du secret d'ingestion ; par défaut dérivée du slug. */
  ingestSecretEnv: envVarName.optional(),
  archived: z.boolean().default(false),
});

export const ingestSchema = z.object({
  /** Préfixe du secret d'ingestion de chaque projet : <préfixe><SLUG_EN_MAJUSCULES>. */
  secretEnvPrefix: envVarName.default("QA_HUB_INGEST_SECRET_"),
  maxPayloadBytes: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024)
    .default(5 * 1024 * 1024),
  /** Pièces jointes conservées (captures, vidéos, traces). */
  attachments: z.enum(["none", "failures-only", "all"]).default("failures-only"),
});

export const retentionSchema = z.object({
  /** Durée de conservation du détail des runs, en mois. */
  detailMonths: z.number().int().min(1).max(120).default(12),
  /** Conserver les agrégats quotidiens au-delà. */
  keepAggregates: z.boolean().default(true),
});

const percent = z.number().min(0).max(100);

export const thresholdsSchema = z
  .object({
    passRate: z
      .object({ ok: percent.default(95), warning: percent.default(80) })
      .prefault({}),
    coverage: z
      .object({ ok: percent.default(75), warning: percent.default(50) })
      .prefault({}),
    flakinessWindowDays: z.number().int().min(1).max(365).default(30),
    trendRuns: z.number().int().min(2).max(200).default(20),
  })
  .superRefine((t, ctx) => {
    for (const key of ["passRate", "coverage"] as const) {
      if (t[key].warning > t[key].ok) {
        ctx.addIssue({
          code: "custom",
          path: [key, "warning"],
          message: "Le seuil d'alerte doit être inférieur ou égal au seuil ok",
        });
      }
    }
  });

export const featuresSchema = z.object({
  dashboard: z.boolean().default(true),
  history: z.boolean().default(true),
  details: z.boolean().default(true),
  compare: z.boolean().default(true),
  quality: z.boolean().default(true),
  /** Régression visuelle : pas encore de source de données (phase 2), désactivée par défaut. */
  visual: z.boolean().default(false),
  testplan: z.boolean().default(true),
  bugs: z.boolean().default(true),
  /** Générateur Gherkin assisté par IA : nécessite une clé d'API. */
  generator: z.boolean().default(false),
  /** Page interne /design : thèmes, couleurs et composants. Hors menu, non indexée. */
  design: z.boolean().default(true),
});

export const notificationChannelSchema = z.object({
  type: z.enum(["slack", "discord", "webhook"]),
  /** Variable d'environnement contenant l'URL du webhook. */
  webhookEnv: envVarName,
  triggers: z.array(z.enum(["on-failure", "daily-digest"])).min(1).default(["on-failure"]),
  /** Projets concernés. Vide : tous. */
  projects: z.array(slug).default([]),
  /** Branches concernées. Vide : toutes. */
  branches: z.array(z.string()).default(["main"]),
});

export const authSchema = z
  .object({
    provider: z.enum(["github", "none"]).default("none"),
    /** Logins GitHub ou e-mails autorisés. */
    allowlist: z.array(z.string().min(1)).default([]),
  })
  .superRefine((auth, ctx) => {
    if (auth.provider !== "none" && auth.allowlist.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["allowlist"],
        message: "Une allowlist non vide est requise quand l'authentification est activée",
      });
    }
  });

export const qaHubConfigSchema = z
  .object({
    /** URL publique de l'instance, pour les liens des notifications. */
    publicUrl: z.url().optional(),
    branding: brandingSchema.prefault({}),
    environments: z.array(environmentSchema).default([]),
    projects: z.array(projectSchema).default([]),
    tracker: trackerSchema.default({ type: "none" }),
    /** Regroupements de suites communs à tous les projets. */
    featureGroups: z
      .array(featureGroupSchema)
      .default([
        { id: "components", title: "Composants", pathSegments: ["components"] },
        { id: "visual", title: "Tests Visuels", pathSegments: ["visual", "visual-tests"] },
      ]),
    ingest: ingestSchema.prefault({}),
    retention: retentionSchema.prefault({}),
    thresholds: thresholdsSchema.prefault({}),
    features: featuresSchema.prefault({}),
    notifications: z.array(notificationChannelSchema).default([]),
    auth: authSchema.prefault({}),
  })
  .superRefine((config, ctx) => {
    const envIds = new Set(config.environments.map((e) => e.id));
    const slugs = new Set<string>();

    config.environments.forEach((env, i) => {
      if (config.environments.findIndex((e) => e.id === env.id) !== i) {
        ctx.addIssue({ code: "custom", path: ["environments", i, "id"], message: `Environnement en double : ${env.id}` });
      }
    });

    config.projects.forEach((project, i) => {
      if (slugs.has(project.slug)) {
        ctx.addIssue({ code: "custom", path: ["projects", i, "slug"], message: `Projet en double : ${project.slug}` });
      }
      slugs.add(project.slug);

      project.environments.forEach((env, j) => {
        if (!envIds.has(env)) {
          ctx.addIssue({
            code: "custom",
            path: ["projects", i, "environments", j],
            message: `Environnement inconnu : ${env}`,
          });
        }
      });

      if (project.defaultEnvironment) {
        const allowed = project.environments.length > 0 ? project.environments : [...envIds];
        if (!allowed.includes(project.defaultEnvironment)) {
          ctx.addIssue({
            code: "custom",
            path: ["projects", i, "defaultEnvironment"],
            message: `Environnement par défaut hors des environnements du projet : ${project.defaultEnvironment}`,
          });
        }
      }

      const tracker = project.tracker ?? config.tracker;
      if (tracker.type === "github" && !tracker.repo && !project.repo) {
        ctx.addIssue({
          code: "custom",
          path: ["projects", i, "repo"],
          message: "repo est requis pour un projet suivi par le tracker GitHub",
        });
      }
    });

    config.notifications.forEach((channel, i) => {
      channel.projects.forEach((p, j) => {
        if (!slugs.has(p)) {
          ctx.addIssue({
            code: "custom",
            path: ["notifications", i, "projects", j],
            message: `Projet inconnu : ${p}`,
          });
        }
      });
    });
  });

/** Configuration telle qu'écrite par une instance (valeurs par défaut facultatives). */
export type QaHubConfigInput = z.input<typeof qaHubConfigSchema>;
/** Configuration validée, toutes valeurs par défaut appliquées. */
export type QaHubConfig = z.output<typeof qaHubConfigSchema>;
export type ProjectConfig = QaHubConfig["projects"][number];
export type FeatureGroupRule = z.output<typeof featureGroupSchema>;
export type NotificationChannel = z.output<typeof notificationChannelSchema>;
