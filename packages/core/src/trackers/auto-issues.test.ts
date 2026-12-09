import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineConfig, type QaHubConfigInput } from "../config";
import type { QaHubDb } from "../db/client";
import { issueRepository } from "../db/repositories/issues";
import { createTestDb } from "../db/test-db";
import { runPayloadSchema, type RunPayloadInput } from "../ingest/payload";
import { createIngestService } from "../ingest/service";
import { MAX_AUTO_ISSUES_PER_RUN } from "./auto-issues";
import { createFakeGithub } from "./fake-github";

let db: QaHubDb;
let close: () => Promise<void>;
let fake: ReturnType<typeof createFakeGithub>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  fake = createFakeGithub();
});

afterEach(() => close());

function service(auto: { enabled?: boolean; branches?: string[] } = {}, extra: Partial<QaHubConfigInput> = {}, token: string | null = "t") {
  return createIngestService({
    db,
    config: defineConfig({
      tracker: { type: "github", autoCreateOnFailure: { enabled: true, ...auto } },
      projects: [{ slug: "shop", label: "Boutique", repo: "acme/shop" }],
      ...extra,
    }),
    env: { GITHUB_TOKEN: token ?? undefined },
    fetch: fake.fetch,
  });
}

const posts = () =>
  fake.calls.filter((c) => c.method === "POST") as ({ body: { title: string; body: string; labels: string[] } } & (typeof fake.calls)[number])[];

function run(overrides: Partial<RunPayloadInput> = {}) {
  return runPayloadSchema.parse({
    project: "shop",
    provider: "github",
    externalRunId: "1",
    branch: "main",
    runUrl: "https://github.com/acme/shop/actions/runs/1",
    startedAt: "2026-12-09T08:00:00Z",
    results: [
      {
        file: "e2e/cart.spec.ts",
        title: "Panier",
        status: "failed",
        browserProject: "chromium",
        attempts: [{ attempt: 0, status: "failed", errorMessage: "Expected 1, received 0" }],
      },
      { file: "e2e/cart.spec.ts", title: "Panier", status: "failed", browserProject: "webkit" },
      { file: "e2e/login.spec.ts", title: "Connexion", status: "flaky" },
      { file: "e2e/home.spec.ts", title: "Accueil", status: "passed" },
    ],
    ...overrides,
  });
}

async function ingest(svc: ReturnType<typeof service>, payload = run()) {
  const result = await svc.ingestRun(payload);
  if (result.ignored) throw new Error("run ignoré");
  return result;
}

describe("création d'issues sur échec", () => {
  it("crée une issue par test en échec (pas pour les instables) et la lie au test", async () => {
    const result = await ingest(service());
    expect(result.autoIssues).toEqual({ created: 1, alreadyTracked: 0, overLimit: 0, errors: [] });

    const [post] = posts();
    expect(post?.body).toMatchObject({ title: "[qa-hub] Panier", labels: ["bug", "qa-hub"] });
    expect(post?.body.body).toContain("Expected 1, received 0");
    expect(post?.body.body).toContain("https://github.com/acme/shop/actions/runs/1");

    const [linked] = await issueRepository(db).list();
    expect(linked).toMatchObject({ issue: { externalId: "100", isBug: true, projectSlug: "shop" }, linkedTests: 1 });
  });

  it("n'en recrée pas tant que le bug lié est ouvert, même au run suivant", async () => {
    const svc = service();
    await ingest(svc);
    const second = await ingest(svc, run({ externalRunId: "2" }));
    expect(second.autoIssues).toMatchObject({ created: 0, alreadyTracked: 1 });
    expect(posts()).toHaveLength(1);
  });

  it("en crée une nouvelle quand le bug précédent est fermé", async () => {
    const svc = service();
    await ingest(svc);
    await issueRepository(db).upsert([
      { trackerType: "github", externalId: "100", statusCategory: "done", url: "https://github.com/acme/shop/issues/100" },
    ]);
    expect((await ingest(svc, run({ externalRunId: "2" }))).autoIssues.created).toBe(1);
  });

  it("ne crée rien pour un test déjà lié à un bug ouvert par un tag", async () => {
    const payload = run();
    payload.results[0]!.tags = ["@bug:12"];
    expect((await ingest(service(), payload)).autoIssues).toMatchObject({ created: 0, alreadyTracked: 1 });
  });

  it("ne crée rien si l'option est désactivée, hors des branches prévues, ou sans jeton", async () => {
    expect((await ingest(service({ enabled: false }))).autoIssues.created).toBe(0);
    expect((await ingest(service({ branches: ["release/*"] }))).autoIssues.created).toBe(0);
    expect((await ingest(service({}, {}, null))).autoIssues.created).toBe(0);
    expect(posts()).toHaveLength(0);
    expect((await ingest(service({ branches: ["release/*"] }), run({ branch: "release/2.0" }))).autoIssues.created).toBe(1);
  });

  it("plafonne le nombre d'issues par run", async () => {
    const results = Array.from({ length: MAX_AUTO_ISSUES_PER_RUN + 3 }, (_, i) => ({
      file: "e2e/a.spec.ts",
      title: `test ${i}`,
      status: "failed",
    }));
    const report = (await ingest(service(), run({ results }))).autoIssues;
    expect(report).toMatchObject({ created: MAX_AUTO_ISSUES_PER_RUN, overLimit: 3 });
  });

  it("rapporte une erreur d'API sans faire échouer l'ingestion", async () => {
    fake.failNextWith(403);
    const result = await ingest(service());
    expect(result.autoIssues.created).toBe(0);
    expect(result.autoIssues.errors[0]).toMatch(/403/);
    expect(result.results).toBe(4);
  });
});
