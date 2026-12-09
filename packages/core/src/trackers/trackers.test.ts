import { describe, expect, it } from "vitest";
import { defineConfig, TRACKER_TYPES, type TrackerConfigInput } from "../config";
import { STATUS_CATEGORIES } from "../config/trackers";
import { createFakeGithub } from "./fake-github";
import { createLinkOnlyTracker, createTracker } from "./factory";
import { createGithubTracker } from "./github";
import type { IssueTracker, NormalizedIssue } from "./types";

async function collect(iterable: AsyncIterable<NormalizedIssue>) {
  const out: NormalizedIssue[] = [];
  for await (const issue of iterable) out.push(issue);
  return out;
}

/**
 * Contrat commun des adapters capables de lire : rejoué sur chaque adapter « read ».
 * Ajouter un adapter (Jira, Linear…) revient à l'appeler ici avec ses fixtures.
 */
function describeReadableTracker(name: string, make: () => IssueTracker) {
  describe(`contrat de lecture : ${name}`, () => {
    it("déclare la lecture et fournit listIssues", () => {
      const tracker = make();
      expect(tracker.capabilities.read).toBe(true);
      expect(tracker.listIssues).toBeTypeOf("function");
    });

    it("renvoie des tickets normalisés, des plus anciens aux plus récents", async () => {
      const issues = await collect(make().listIssues!());
      expect(issues.length).toBeGreaterThan(0);
      for (const issue of issues) {
        expect(STATUS_CATEGORIES).toContain(issue.statusCategory);
        expect(issue.externalId).not.toBe("");
        expect(issue.url).toMatch(/^https:\/\//);
        expect(issue.resolvedAt === null || issue.statusCategory === "done").toBe(true);
      }
      const times = issues.map((i) => i.updatedAt.getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b));
    });

    it("ne renvoie que les tickets modifiés depuis la date donnée", async () => {
      const all = await collect(make().listIssues!());
      const cut = all[Math.floor(all.length / 2)]!.updatedAt;
      const recent = await collect(make().listIssues!(cut));
      expect(recent.length).toBeLessThan(all.length);
      expect(recent.every((i) => i.updatedAt >= cut)).toBe(true);
    });

    it("construit l'URL d'un ticket comme celle que renvoie l'API", async () => {
      const tracker = make();
      const [first] = await collect(tracker.listIssues!());
      expect(tracker.buildUrl(first!.externalId)).toBe(first!.url);
    });
  });
}

const githubConfig = (extra: Partial<Extract<TrackerConfigInput, { type: "github" }>> = {}) => {
  const { tracker } = defineConfig({ tracker: { type: "github", repo: "acme/shop", ...extra } });
  if (tracker.type !== "github") throw new Error("tracker GitHub attendu");
  return tracker;
};

describeReadableTracker("github", () => createGithubTracker(githubConfig(), { fetch: createFakeGithub().fetch }));

describe("tracker GitHub", () => {
  it("lit toutes les pages, ignore les pull requests et regroupe les statuts", async () => {
    const fake = createFakeGithub();
    const issues = await collect(createGithubTracker(githubConfig(), { fetch: fake.fetch, token: "t" }).listIssues!());

    expect(issues.map((i) => [i.externalId, i.statusCategory, i.rawStatus, i.isBug, i.priority])).toEqual([
      ["12", "todo", "open", true, "P1"],
      ["13", "todo", "open", false, null],
      ["15", "in_progress", "in-progress", true, "priority: high"],
      ["16", "done", "closed:completed", true, null],
    ]);
    expect(issues.find((i) => i.externalId === "16")?.resolvedAt?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[0]!.url.searchParams.get("state")).toBe("all");
    expect(fake.calls[0]!.headers.get("authorization")).toBe("Bearer t");
  });

  it("applique statusMapping avant les règles par défaut", async () => {
    const tracker = createGithubTracker(githubConfig({ statusMapping: { "closed:completed": "in_progress", p1: "done" } }), {
      fetch: createFakeGithub().fetch,
    });
    const issues = await collect(tracker.listIssues!());
    expect(issues.find((i) => i.externalId === "16")?.statusCategory).toBe("in_progress");
    expect(issues.find((i) => i.externalId === "12")?.statusCategory).toBe("done");
  });

  it("respecte des libellés de bug et d'avancement personnalisés", async () => {
    const tracker = createGithubTracker(githubConfig({ bugLabels: ["enhancement"], inProgressLabels: ["P1"] }), {
      fetch: createFakeGithub().fetch,
    });
    const issues = await collect(tracker.listIssues!());
    expect(issues.filter((i) => i.isBug).map((i) => i.externalId)).toEqual(["13"]);
    expect(issues.find((i) => i.externalId === "12")?.statusCategory).toBe("in_progress");
  });

  it("crée une issue avec les libellés demandés", async () => {
    const fake = createFakeGithub();
    const tracker = createGithubTracker(githubConfig(), { fetch: fake.fetch, token: "t" });
    const created = await tracker.createIssue!({ title: "Échec", body: "détail", labels: ["bug", "qa-hub"] });
    expect(created).toMatchObject({ externalId: "100", statusCategory: "todo", isBug: true, labels: ["bug", "qa-hub"] });
    expect(fake.calls.at(-1)).toMatchObject({ method: "POST", body: { title: "Échec", labels: ["bug", "qa-hub"] } });
  });

  it("ne crée rien sans jeton et signale les erreurs d'API", async () => {
    const fake = createFakeGithub();
    const anonymous = createGithubTracker(githubConfig(), { fetch: fake.fetch });
    expect(anonymous.capabilities).toEqual({ read: true, create: false, comment: false });
    await expect(anonymous.createIssue!({ title: "x", body: "" })).rejects.toThrow(/jeton/);

    fake.failNextWith(403);
    await expect(collect(anonymous.listIssues!())).rejects.toThrow(/403/);
  });

  it("prend le dépôt du projet quand le tracker n'en déclare pas", async () => {
    const config = defineConfig({
      tracker: { type: "github" },
      projects: [{ slug: "shop", label: "Boutique", repo: "acme/shop" }],
    });
    const tracker = createTracker(config, config.projects[0]!, { env: { GITHUB_TOKEN: "t" }, fetch: createFakeGithub().fetch });
    expect(tracker.capabilities).toEqual({ read: true, create: true, comment: false });
    expect(tracker.buildUrl("7")).toBe("https://github.com/acme/shop/issues/7");
    expect((await collect(tracker.listIssues!())).length).toBe(4);
  });
});

describe("trackers en mode liens", () => {
  const configs: Record<string, TrackerConfigInput> = {
    gitlab: { type: "gitlab", baseUrl: "https://gitlab.example.com", repo: "acme/shop" },
    jira: { type: "jira", baseUrl: "https://acme.atlassian.net" },
    linear: { type: "linear", baseUrl: "https://linear.app/acme" },
    "azure-boards": { type: "azure-boards", baseUrl: "https://dev.azure.com/acme/shop" },
    trello: { type: "trello" },
    asana: { type: "asana" },
    clickup: { type: "clickup" },
    youtrack: { type: "youtrack", baseUrl: "https://acme.youtrack.cloud" },
    shortcut: { type: "shortcut", baseUrl: "https://app.shortcut.com/acme" },
    redmine: { type: "redmine", baseUrl: "https://redmine.example.com" },
    mantis: { type: "mantis", baseUrl: "https://mantis.example.com" },
    gitea: { type: "gitea", baseUrl: "https://gitea.example.com", repo: "acme/shop" },
    monday: { type: "monday", baseUrl: "https://acme.monday.com" },
    notion: { type: "notion" },
    zendesk: { type: "zendesk", baseUrl: "https://acme.zendesk.com" },
  };

  it("couvre tous les types sauf github, internal et none", () => {
    expect(Object.keys(configs).sort()).toEqual(
      TRACKER_TYPES.filter((t) => !["github", "internal", "none"].includes(t)).sort(),
    );
  });

  it.each(Object.entries(configs))("%s : construit les URL, sans lecture ni création", (_, input) => {
    const config = defineConfig({ tracker: input, projects: [{ slug: "shop", label: "Boutique" }] });
    const tracker = createTracker(config, config.projects[0]!);
    expect(tracker.capabilities).toEqual({ read: false, create: false, comment: false });
    expect(tracker.listIssues).toBeUndefined();
    expect(tracker.buildUrl("ABC-1")).toMatch(/^https:\/\/.+ABC-1/);
  });

  it("internal et none n'ont pas d'URL", () => {
    for (const type of ["internal", "none"] as const) {
      const { tracker } = defineConfig({ tracker: { type } });
      expect(createLinkOnlyTracker(tracker).buildUrl("1")).toBeNull();
    }
  });
});
