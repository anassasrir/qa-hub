import { count, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineConfig, type QaHubConfigInput } from "../config";
import type { QaHubDb } from "../db/client";
import { issueRepository } from "../db/repositories/issues";
import { attachments, issues, qualitySnapshots, testCases, testIssueLinks, testResults, testRuns } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { createMemoryAttachmentStore } from "./attachments";
import { createIngestHandlers } from "./http";
import type { QualityPayloadInput, RunPayloadInput } from "./payload";

const SECRET = "s3cret-shop";
const PNG = Buffer.from("fake-png").toString("base64");

const baseConfig: QaHubConfigInput = {
  environments: [
    { id: "staging", label: "Recette" },
    { id: "prod", label: "Production" },
  ],
  tracker: { type: "github" },
  featureGroups: [{ id: "visual", title: "Visuel", pathSegments: ["visual"] }],
  projects: [
    { slug: "shop", label: "Boutique", repo: "acme/shop", defaultEnvironment: "staging", allowedBranches: ["main", "release/*"] },
    { slug: "old", label: "Ancien", repo: "acme/old", archived: true },
  ],
};

let db: QaHubDb;
let close: () => Promise<void>;
let store: ReturnType<typeof createMemoryAttachmentStore>;
let handlers: ReturnType<typeof createIngestHandlers>;

function setup(overrides: Partial<QaHubConfigInput> = {}) {
  store = createMemoryAttachmentStore();
  handlers = createIngestHandlers({
    db,
    config: defineConfig({ ...baseConfig, ...overrides }),
    env: { QA_HUB_INGEST_SECRET_SHOP: SECRET, QA_HUB_INGEST_SECRET_OLD: "x" },
    attachments: store,
  });
}

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  setup();
});

afterEach(() => close());

function runPayload(overrides: Partial<RunPayloadInput> = {}): RunPayloadInput {
  return {
    project: "shop",
    provider: "GitHub",
    externalRunId: "4242-1",
    runUrl: "https://github.com/acme/shop/actions/runs/4242",
    branch: "main",
    commitSha: "abc123",
    startedAt: "2026-12-09T08:00:00Z",
    durationMs: 90_000,
    results: [
      {
        file: "e2e/cart.spec.ts",
        title: "Panier › ajoute un article @bug:12",
        browserProject: "Desktop Chrome",
        status: "unexpected",
        retries: 1,
        tags: ["@smoke", "@issue:34"],
        attempts: [
          {
            attempt: 0,
            status: "failed",
            errorMessage: "\u001b[31mExpected 1\u001b[39m",
            steps: [{ title: "ouvrir le panier" }],
            attachments: [{ name: "screenshot.png", contentType: "image/png", body: PNG }],
          },
          { attempt: 1, status: "timedOut" },
        ],
      },
      {
        file: "e2e/visual/home.spec.ts",
        title: "Accueil",
        browserProject: "chromium",
        status: "expected",
        attempts: [{ attempt: 0, status: "passed", attachments: [{ name: "trace.zip", contentType: "application/zip", body: PNG }] }],
      },
    ],
    ...overrides,
  };
}

function post(path: "runs" | "quality", body: unknown, init: { token?: string | null; contentType?: string } = {}) {
  const headers: Record<string, string> = { "content-type": init.contentType ?? "application/json" };
  if (init.token !== null) headers.authorization = `Bearer ${init.token ?? SECRET}`;
  const request = new Request(`http://localhost/api/ingest/${path}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return path === "runs" ? handlers.runs(request) : handlers.quality(request);
}

const rows = async (table: PgTable) => (await db.select({ n: count() }).from(table))[0]?.n ?? 0;

describe("POST /api/ingest/runs", () => {
  it("enregistre un run normalisé, ses pièces jointes et les liens vers les issues", async () => {
    const res = await post("runs", runPayload());
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true, created: true, results: 2, issueLinks: 2, attachmentsStored: 1 });

    const [run] = await db.select().from(testRuns);
    expect(run).toMatchObject({ provider: "github", environment: "staging", total: 2, passed: 1, failed: 1 });

    const results = await db.select().from(testResults).orderBy(testResults.id);
    expect(results.map((r) => [r.browserProject, r.status])).toEqual([
      ["chromium", "failed"],
      ["chromium", "passed"],
    ]);
    const cases = await db.select().from(testCases).orderBy(testCases.file);
    expect(cases.map((c) => c.category)).toEqual([null, "visual"]);

    // Politique « failures-only » : seule la capture de la tentative en échec est gardée.
    const [file] = await db.select().from(attachments);
    expect(store.files.get(file!.storageKey)?.contentType).toBe("image/png");
    expect(store.files.size).toBe(1);

    const linked = await db.select({ id: issues.externalId, url: issues.url }).from(issues).orderBy(issues.externalId);
    expect(linked).toEqual([
      { id: "12", url: "https://github.com/acme/shop/issues/12" },
      { id: "34", url: "https://github.com/acme/shop/issues/34" },
    ]);
  });

  it("est idempotent : rejouer le même run ne change rien", async () => {
    await post("runs", runPayload());
    const before = [await rows(testRuns), await rows(testResults), await rows(attachments), await rows(testIssueLinks)];
    const res = await post("runs", runPayload());
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ created: false });
    expect([await rows(testRuns), await rows(testResults), await rows(attachments), await rows(testIssueLinks)]).toEqual(before);
    expect(store.files.size).toBe(1);
  });

  it("recalcule les liens quand un tag disparaît, sans écraser le statut synchronisé", async () => {
    await post("runs", runPayload());
    // Le tracker a synchronisé l'issue 34 entre-temps.
    await issueRepository(db).upsert([
      { trackerType: "github", externalId: "34", statusCategory: "done", url: "https://github.com/acme/shop/issues/34", title: "Bug" },
    ]);
    const payload = runPayload({ externalRunId: "4243-1" });
    payload.results[0] = { ...payload.results[0]!, tags: ["@smoke"] };
    await post("runs", payload);

    const [issue34] = await db.select().from(issues).where(eq(issues.externalId, "34"));
    expect(issue34).toMatchObject({ statusCategory: "done", title: "Bug" });
    const links = await db.select().from(testIssueLinks);
    expect(links).toHaveLength(1);
    expect(links.map((l) => l.issueId)).not.toContain(issue34!.id);
  });

  it("ignore une branche non suivie (202) et accepte les motifs", async () => {
    const ignored = await post("runs", runPayload({ branch: "feat/x" }));
    expect(ignored.status).toBe(202);
    expect(await ignored.json()).toMatchObject({ ignored: true });
    expect(await rows(testRuns)).toBe(0);
    expect((await post("runs", runPayload({ branch: "release/1.2" }))).status).toBe(201);
  });

  it("refuse un jeton absent ou faux, et un projet inconnu, de la même façon (401)", async () => {
    for (const res of [
      await post("runs", runPayload(), { token: null }),
      await post("runs", runPayload(), { token: "faux" }),
      await post("runs", runPayload({ project: "inconnu" })),
    ]) {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ ok: false, error: "Non autorisé" });
    }
  });

  it("refuse un projet archivé (409)", async () => {
    const res = await post("runs", runPayload({ project: "old" }), { token: "x" });
    expect(res.status).toBe(409);
  });

  it("valide le payload (422), le JSON (400), le Content-Type (415) et la taille (413)", async () => {
    const invalid = await post("runs", runPayload({ results: [{ file: "a.ts", title: "t", status: "ok" }] }));
    expect(invalid.status).toBe(422);
    expect(JSON.stringify(await invalid.json())).toContain("Statut inconnu");

    expect((await post("runs", runPayload({ environment: "qa" }))).status).toBe(422);
    expect((await post("runs", "{pas du json")).status).toBe(400);
    expect((await post("runs", runPayload(), { contentType: "text/plain" })).status).toBe(415);

    setup({ ingest: { maxPayloadBytes: 200 } });
    expect((await post("runs", runPayload())).status).toBe(413);
  });

  it("n'enregistre pas les pièces jointes quand la politique est « none »", async () => {
    setup({ ingest: { attachments: "none" } });
    expect(await (await post("runs", runPayload())).json()).toMatchObject({ attachmentsStored: 0 });
    expect(store.files.size).toBe(0);
  });
});

describe("POST /api/ingest/quality", () => {
  const quality = (overrides: Partial<QualityPayloadInput> = {}): QualityPayloadInput => ({
    project: "shop",
    measuredAt: "2026-12-09T08:05:00Z",
    branch: "main",
    commitSha: "abc123",
    reports: [
      { reportType: "coverage", coveragePct: "81,5 %" },
      { reportType: "lint", errors: 0, warnings: 3 },
      { reportType: "audit", vulnHigh: 1, details: { advisories: ["GHSA-1"] } },
    ],
    ...overrides,
  });

  it("enregistre une mesure par rapport", async () => {
    const res = await post("quality", quality());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, snapshots: 3 });
    const [coverage] = await db.select().from(qualitySnapshots).where(eq(qualitySnapshots.reportType, "coverage"));
    expect(coverage?.coveragePct).toBe(81.5);
    // Rejouer remplace au lieu de dupliquer.
    await post("quality", quality());
    expect(await rows(qualitySnapshots)).toBe(3);
  });

  it("refuse deux rapports du même type et un pourcentage invalide", async () => {
    expect((await post("quality", quality({ reports: [{ reportType: "lint" }, { reportType: "lint" }] }))).status).toBe(422);
    expect((await post("quality", quality({ reports: [{ reportType: "coverage", coveragePct: "beaucoup" }] }))).status).toBe(422);
  });
});
