import { describe, expect, it } from "vitest";
import {
  DEFAULT_ISSUE_URL_TEMPLATES,
  QaHubConfigError,
  TRACKER_TYPES,
  defineConfig,
  featureGroupsFor,
  ingestSecretEnvName,
  isLinkOnlyTracker,
  parseConfig,
  resolveTracker,
} from "./index";

const env = [
  { id: "staging", label: "Staging" },
  { id: "prod", label: "Production" },
];

function issuesOf(input: unknown): string[] {
  const result = parseConfig(input);
  if (result.success) return [];
  return result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
}

describe("defineConfig", () => {
  it("accepte une configuration vide : le white label ne contient rien", () => {
    const config = defineConfig();
    expect(config.projects).toEqual([]);
    expect(config.environments).toEqual([]);
    expect(config.tracker).toEqual({ type: "none" });
    expect(config.branding.name).toBe("QA Hub");
    expect(config.auth.provider).toBe("none");
  });

  it("applique les valeurs par défaut de chaque section", () => {
    const config = defineConfig({});
    expect(config.branding.theme).toBe("classic");
    expect(config.branding.colors).toEqual({});
    expect(config.features.design).toBe(true);
    expect(config.ingest).toEqual({
      secretEnvPrefix: "QA_HUB_INGEST_SECRET_",
      maxPayloadBytes: 5 * 1024 * 1024,
      attachments: "failures-only",
    });
    expect(config.retention).toEqual({ detailMonths: 12, keepAggregates: true });
    expect(config.thresholds.passRate).toEqual({ ok: 95, warning: 80 });
    expect(config.thresholds.coverage).toEqual({ ok: 75, warning: 50 });
    expect(config.features.generator).toBe(false);
    expect(config.features.bugs).toBe(true);
    expect(config.featureGroups.map((g) => g.id)).toEqual(["components", "visual"]);
  });

  it("accepte une configuration complète", () => {
    const config = defineConfig({
      publicUrl: "https://qa.example.com",
      branding: {
        name: "Acme QA",
        logoUrl: "/logo.svg",
        locale: "en",
        colors: { primary: "#000000" },
      },
      environments: env,
      projects: [
        {
          slug: "shop",
          label: "Boutique",
          repo: "acme/shop",
          url: "https://shop.example.com",
          environments: ["staging", "prod"],
          defaultEnvironment: "prod",
          allowedBranches: ["main", "staging"],
          featureGroups: [{ id: "checkout", title: "Tunnel de commande", pathSegments: ["checkout"] }],
        },
      ],
      tracker: { type: "github", autoCreateOnFailure: { enabled: true } },
      notifications: [{ type: "slack", webhookEnv: "SLACK_WEBHOOK_URL", projects: ["shop"] }],
      auth: { provider: "github", allowlist: ["acme-admin"] },
    });

    expect(config.branding.colors).toEqual({ primary: "#000000" });
    expect(config.projects[0].archived).toBe(false);
    expect(config.notifications[0].triggers).toEqual(["on-failure"]);
    const tracker = resolveTracker(config, config.projects[0]);
    expect(tracker.type).toBe("github");
    if (tracker.type === "github") {
      expect(tracker.tokenEnv).toBe("GITHUB_TOKEN");
      expect(tracker.bugLabels).toEqual(["bug"]);
      expect(tracker.autoCreateOnFailure).toEqual({
        enabled: true,
        branches: ["main"],
        labels: ["bug", "qa-hub"],
      });
    }
  });

  it("lève une QaHubConfigError lisible si la configuration est invalide", () => {
    expect(() => defineConfig({ projects: [{ slug: "Mon Projet", label: "x" }] })).toThrow(
      QaHubConfigError,
    );
    expect(() => defineConfig({ projects: [{ slug: "Mon Projet", label: "x" }] })).toThrow(
      /projects\[0\]\.slug|kebab-case/,
    );
  });
});

describe("validation croisée", () => {
  it("refuse les projets en double", () => {
    expect(
      issuesOf({
        projects: [
          { slug: "a", label: "A" },
          { slug: "a", label: "A bis" },
        ],
      }),
    ).toContain("projects.1.slug: Projet en double : a");
  });

  it("refuse les environnements inconnus ou en double", () => {
    expect(
      issuesOf({
        environments: [...env, { id: "prod", label: "Prod bis" }],
        projects: [{ slug: "a", label: "A", environments: ["dev"] }],
      }),
    ).toEqual(
      expect.arrayContaining([
        "environments.2.id: Environnement en double : prod",
        "projects.0.environments.0: Environnement inconnu : dev",
      ]),
    );
  });

  it("refuse un environnement par défaut hors des environnements du projet", () => {
    expect(
      issuesOf({
        environments: env,
        projects: [{ slug: "a", label: "A", environments: ["staging"], defaultEnvironment: "prod" }],
      }),
    ).toEqual([
      "projects.0.defaultEnvironment: Environnement par défaut hors des environnements du projet : prod",
    ]);
  });

  it("exige un dépôt pour les projets suivis par le tracker GitHub", () => {
    expect(issuesOf({ tracker: { type: "github" }, projects: [{ slug: "a", label: "A" }] })).toEqual([
      "projects.0.repo: repo est requis pour un projet suivi par le tracker GitHub",
    ]);
    expect(
      issuesOf({ tracker: { type: "github", repo: "acme/issues" }, projects: [{ slug: "a", label: "A" }] }),
    ).toEqual([]);
  });

  it("refuse une notification visant un projet inconnu", () => {
    expect(
      issuesOf({ notifications: [{ type: "webhook", webhookEnv: "HOOK_URL", projects: ["x"] }] }),
    ).toEqual(["notifications.0.projects.0: Projet inconnu : x"]);
  });

  it("refuse un seuil d'alerte supérieur au seuil ok", () => {
    expect(issuesOf({ thresholds: { passRate: { ok: 80, warning: 90 } } })).toEqual([
      "thresholds.passRate.warning: Le seuil d'alerte doit être inférieur ou égal au seuil ok",
    ]);
  });

  it("exige une allowlist quand l'authentification est activée", () => {
    expect(issuesOf({ auth: { provider: "github" } })).toEqual([
      "auth.allowlist: Une allowlist non vide est requise quand l'authentification est activée",
    ]);
  });

  it("refuse un nom de variable d'environnement invalide", () => {
    expect(issuesOf({ notifications: [{ type: "slack", webhookEnv: "slack-url" }] })).toHaveLength(1);
  });
});

describe("trackers", () => {
  const linkOnly = TRACKER_TYPES.filter((t) => !["github", "internal", "none"].includes(t));

  it.each(linkOnly)("accepte le tracker « %s » en mode liens", (type) => {
    const tracker = {
      type,
      baseUrl: "https://tracker.example.com",
      projectKey: "ACME",
      tokenEnv: "TRACKER_TOKEN",
    };
    const config = defineConfig({ tracker } as never);
    expect(config.tracker.type).toBe(type);
    expect(isLinkOnlyTracker(config.tracker)).toBe(true);
    if (isLinkOnlyTracker(config.tracker)) {
      expect(config.tracker.tagPrefixes).toEqual(["@bug:", "@issue:"]);
    }
  });

  it("exige baseUrl quand le modèle d'URL l'utilise", () => {
    expect(issuesOf({ tracker: { type: "jira" } })).toEqual([
      "tracker.baseUrl: baseUrl est requis pour le tracker « jira »",
    ]);
    // Trello a une URL fixe : pas de baseUrl nécessaire.
    expect(issuesOf({ tracker: { type: "trello" } })).toEqual([]);
    // Un modèle personnalisé sans {baseUrl} lève l'exigence.
    expect(
      issuesOf({ tracker: { type: "jira", issueUrlTemplate: "https://jira.example.com/browse/{id}" } }),
    ).toEqual([]);
  });

  it("définit un modèle d'URL pour chaque tracker externe", () => {
    for (const type of TRACKER_TYPES) {
      if (type === "internal" || type === "none") continue;
      expect(DEFAULT_ISSUE_URL_TEMPLATES[type]).toContain("{id}");
    }
  });

  it("accepte les trackers internal et none", () => {
    expect(defineConfig({ tracker: { type: "internal" } }).tracker.type).toBe("internal");
    expect(defineConfig({ tracker: { type: "none" } }).tracker).toEqual({ type: "none" });
  });

  it("refuse un type de tracker inconnu", () => {
    expect(issuesOf({ tracker: { type: "bugzilla" } })).toHaveLength(1);
  });

  it("laisse un projet surcharger le tracker de l'instance", () => {
    const config = defineConfig({
      tracker: { type: "github", repo: "acme/issues" },
      projects: [
        { slug: "a", label: "A" },
        { slug: "b", label: "B", tracker: { type: "linear", baseUrl: "https://linear.app/acme" } },
      ],
    });
    expect(resolveTracker(config, config.projects[0]).type).toBe("github");
    expect(resolveTracker(config, config.projects[1]).type).toBe("linear");
  });
});

describe("helpers", () => {
  const config = defineConfig({
    projects: [
      { slug: "mon-projet", label: "Mon projet" },
      { slug: "autre", label: "Autre", ingestSecretEnv: "AUTRE_SECRET" },
    ],
  });

  it("dérive le nom du secret d'ingestion depuis le slug", () => {
    expect(ingestSecretEnvName(config, config.projects[0])).toBe("QA_HUB_INGEST_SECRET_MON_PROJET");
    expect(ingestSecretEnvName(config, config.projects[1])).toBe("AUTRE_SECRET");
  });

  it("place les regroupements du projet avant ceux de l'instance", () => {
    const withGroups = defineConfig({
      projects: [
        { slug: "a", label: "A", featureGroups: [{ id: "checkout", title: "Commande", pathSegments: ["checkout"] }] },
      ],
    });
    expect(featureGroupsFor(withGroups, withGroups.projects[0]).map((g) => g.id)).toEqual([
      "checkout",
      "components",
      "visual",
    ]);
  });
});
