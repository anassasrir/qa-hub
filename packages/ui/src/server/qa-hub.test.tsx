// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { defineConfig, type QaHubConfigInput } from "@anassasrir/qa-hub-core/config";
import { schema, type QaHubDb } from "@anassasrir/qa-hub-core/db";
import { MIGRATIONS_FOLDER } from "@anassasrir/qa-hub-core/migrations";
import { createMemoryAttachmentStore } from "@anassasrir/qa-hub-core/ingest";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BugsView } from "../lib/bugs";
import type { QualityView } from "../lib/quality";
import type { RunData, TestSuite } from "../lib/utils";
import { createQaHub } from "./qa-hub";

const fixture = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../core/scripts/fixtures/run.json"), "utf8"),
) as Record<string, unknown>;

const baseConfig: QaHubConfigInput = {
  branding: { name: "Recette Acme", colors: { primary: "#0a0" } },
  environments: [{ id: "local", label: "Local" }],
  projects: [
    { slug: "demo", label: "Démo", defaultEnvironment: "local" },
    { slug: "autre", label: "Autre" },
  ],
};

let client: PGlite;
let db: QaHubDb;

beforeEach(async () => {
  client = new PGlite();
  const pg = drizzle({ client, schema });
  await migrate(pg, { migrationsFolder: MIGRATIONS_FOLDER });
  db = pg as unknown as QaHubDb;
});
afterEach(() => client.close());

function setup(overrides: QaHubConfigInput = {}) {
  const attachments = createMemoryAttachmentStore();
  const qaHub = createQaHub({
    config: defineConfig({ ...baseConfig, ...overrides }),
    db: () => db,
    attachments,
    env: { QA_HUB_INGEST_SECRET_DEMO: "s3cret" },
  });
  return { qaHub, attachments };
}

const post = (body: unknown, token = "s3cret") =>
  new Request("http://localhost/api/ingest/runs", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const page = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });

/** Props passées au composant client rendu par une page serveur (sous son `<Suspense>`). */
async function clientProps<T>(element: Promise<React.ReactElement>): Promise<T> {
  const suspense = (await element) as React.ReactElement<{ children: React.ReactElement<T> }>;
  return suspense.props.children.props;
}

describe("createQaHub", () => {
  it("ingère un run puis l'affiche dans les pages, tentatives et pièces jointes comprises", async () => {
    const { qaHub } = setup();
    const res = await qaHub.routes.ingestRuns(post({ ...fixture, schemaVersion: 1 }));
    expect(res.status).toBe(201);

    const { history } = await clientProps<{ history: RunData[] }>(qaHub.pages.Dashboard(page()));
    expect(history).toHaveLength(1);
    const [run] = history;
    expect(run).toMatchObject({ project: "demo", branch: "main", commitSha: "abc1234" });
    expect(run!.stats.total).toBe(run!.tests.length);
    // Sans détail demandé, les tentatives ne sont pas chargées.
    expect(run!.tests.every((t) => t.results.length === 0)).toBe(true);

    const { allRuns } = await clientProps<{ allRuns: RunData[] }>(qaHub.pages.Details(page({ project: "demo" })));
    const failing = allRuns[0]!.tests.find((t) => t.title === "Panier › ajoute un article")!;
    expect(failing.status).toBe("failed");
    expect(failing.results.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(failing.results[0]!.error?.message).toBe("Expected: 1\nReceived: 0");
    expect(failing.results[0]!.steps?.map((s) => s.title)).toEqual(["ouvrir la page", "cliquer sur Ajouter"]);

    const attachment = failing.results[0]!.attachments[0]!;
    expect(attachment.path).toMatch(/^\/api\/attachments\/demo\//);
    const key = attachment.path.replace("/api/attachments/", "").split("/");
    const file = await qaHub.routes.getAttachment(new Request("http://localhost"), {
      params: Promise.resolve({ key }),
    });
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/png");
    expect(file.headers.get("content-security-policy")).toBe("sandbox");
    expect(await file.text()).toBe("capture-de-demo");
  });

  it("filtre par projet et ignore un projet inconnu", async () => {
    const { qaHub } = setup();
    await qaHub.routes.ingestRuns(post({ ...fixture, schemaVersion: 1 }));
    const demo = await clientProps<{ history: RunData[] }>(qaHub.pages.History(page({ project: "demo" })));
    const other = await clientProps<{ history: RunData[] }>(qaHub.pages.History(page({ project: "autre" })));
    const unknown = await clientProps<{ history: RunData[] }>(qaHub.pages.Compare(page({ project: "inconnu" })));
    expect([demo.history.length, other.history.length, unknown.history.length]).toEqual([1, 0, 0]);

    const missing = await clientProps<{ allRuns: RunData[] }>(qaHub.pages.Details(page({ id: "999" })));
    expect(missing.allRuns).toEqual([]);
  });

  it("affiche les mesures de qualité ingérées, la plus récente d'abord", async () => {
    const { qaHub } = setup();
    const quality = JSON.parse(
      readFileSync(path.resolve(import.meta.dirname, "../../../core/scripts/fixtures/quality.json"), "utf8"),
    ) as Record<string, unknown>;
    const send = (measuredAt: string, coveragePct: number) =>
      qaHub.routes.ingestQuality(
        new Request("http://localhost/api/ingest/quality", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer s3cret" },
          body: JSON.stringify({
            ...quality,
            schemaVersion: 1,
            measuredAt,
            reports: [{ reportType: "coverage", coveragePct }],
          }),
        }),
      );
    expect((await send("2026-12-08T08:00:00Z", 70)).status).toBe(201);
    expect((await send("2026-12-09T08:00:00Z", 72.5)).status).toBe(201);

    const { views } = await clientProps<{ views: QualityView[] }>(qaHub.pages.Quality(page({ project: "demo" })));
    expect(views.map((v) => v.project)).toEqual([{ slug: "demo", label: "Démo" }]);
    expect(views[0]!.reports.coverage.map((p) => [p.coveragePct, p.deltaCoveragePct])).toEqual([
      [72.5, 2.5],
      [70, null],
    ]);
    expect(views[0]!.reports.lint).toEqual([]);
  });

  it("construit le plan de test à partir des cas exécutés par la CI", async () => {
    const { qaHub } = setup();
    // Le plan ne garde que les cas vus récemment : le run est daté d'aujourd'hui.
    await qaHub.routes.ingestRuns(post({ ...fixture, schemaVersion: 1, startedAt: new Date().toISOString() }));
    const { initialTestPlan, allRuns } = await clientProps<{ initialTestPlan: TestSuite[]; allRuns: RunData[] }>(
      qaHub.pages.TestPlan(page({ project: "demo" })),
    );
    expect(initialTestPlan.every((s) => s.project === "demo")).toBe(true);
    const cases = initialTestPlan.flatMap((s) => s.testCases);
    expect(cases.map((c) => c.title)).toContain("Panier › ajoute un article");
    expect(cases.every((c) => c.automated)).toBe(true);
    expect(allRuns).toHaveLength(1);
  });

  it("liste les tickets liés par les tags, avec les indicateurs du tracker GitHub", async () => {
    const { qaHub } = setup({ tracker: { type: "github", repo: "acme/demo" } });
    await qaHub.routes.ingestRuns(post({ ...fixture, schemaVersion: 1 }));
    const { views } = await clientProps<{ views: BugsView[] }>(qaHub.pages.Bugs(page({ project: "demo" })));
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ trackerType: "github", canRead: true, metrics: { open: expect.any(Number) } });
    const bug12 = views[0]!.issues.find((i) => i.externalId === "12")!;
    expect(bug12.url).toBe("https://github.com/acme/demo/issues/12");
    expect(bug12.tests.map((t) => t.title)).toContain("Panier › ajoute un article");

    const linksOnly = setup({ tracker: { type: "jira", baseUrl: "https://acme.atlassian.net" } });
    const jira = await clientProps<{ views: BugsView[] }>(linksOnly.qaHub.pages.Bugs(page({ project: "demo" })));
    expect(jira.views[0]).toMatchObject({ trackerType: "jira", canRead: false, metrics: null });
  });

  it("refuse l'ingestion avec un mauvais secret", async () => {
    const { qaHub } = setup();
    expect((await qaHub.routes.ingestRuns(post({ ...fixture, schemaVersion: 1 }, "faux"))).status).toBe(401);
  });

  it("répond 404 pour une page désactivée ou une pièce jointe inconnue", async () => {
    const { qaHub } = setup({ features: { compare: false } });
    await expect(qaHub.pages.Compare(page())).rejects.toThrow();
    const res = await qaHub.routes.getAttachment(new Request("http://localhost"), {
      params: Promise.resolve({ key: ["demo", "absente"] }),
    });
    expect(res.status).toBe(404);
  });

  it("expose une configuration publique sans secret et le thème de la marque", () => {
    const { qaHub } = setup({
      tracker: { type: "github", repo: "acme/demo", tokenEnv: "GH_TOKEN" },
    });
    expect(qaHub.metadata.title).toBe("Recette Acme");
    expect(qaHub.publicConfig.branding.theme.id).toBe("classic");
    expect(qaHub.publicConfig.branding.theme.colors.primary).toBe("#00aa00");
    expect(qaHub.publicConfig.branding.theme.colors.passed).toBe("#76b09a");
    expect(qaHub.publicConfig.projects.map((p) => p.slug)).toEqual(["demo", "autre"]);
    const serialized = JSON.stringify(qaHub.publicConfig);
    expect(serialized).not.toMatch(/GH_TOKEN|tracker|ingest|secret/i);
  });
});
