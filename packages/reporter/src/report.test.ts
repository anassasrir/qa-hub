import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { defineConfig } from "@anassasrir/qa-hub-core/config";
import { createRepositories, schema, type QaHubDb } from "@anassasrir/qa-hub-core/db";
import { MIGRATIONS_FOLDER } from "@anassasrir/qa-hub-core/migrations";
import { createIngestHandlers } from "@anassasrir/qa-hub-core/ingest";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_REPORTS, report, succeeded, type ReporterOptions } from "./report";
import { postJson } from "./send";

const fixtures = path.resolve(import.meta.dirname, "../fixtures");
const noSleep = async () => {};

/** Dépôt temporaire contenant les rapports de référence, aux emplacements par défaut. */
function workspace(files: Partial<Record<keyof typeof DEFAULT_REPORTS, string>> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "qa-hub-reporter-"));
  const put = (relative: string, content: string) => {
    mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    writeFileSync(path.join(dir, relative), content);
  };
  // Les fichiers des rapports sont exprimés depuis `/repo` : on les ramène au dépôt temporaire.
  const rebase = (name: string) => readFileSync(path.join(fixtures, name), "utf8").replaceAll("/repo", dir.split(path.sep).join("/"));
  put(DEFAULT_REPORTS.playwright, files.playwright ?? rebase("playwright.json"));
  put(DEFAULT_REPORTS.vitest, files.vitest ?? rebase("vitest.json"));
  put(DEFAULT_REPORTS.coverage, files.coverage ?? JSON.stringify({ total: { lines: { pct: 81.5 } } }));
  if (files.eslint) put(DEFAULT_REPORTS.eslint, files.eslint);
  return dir;
}

const options = (cwd: string, extra: Partial<ReporterOptions> = {}): ReporterOptions => ({
  url: "https://qa.example.com",
  token: "secret",
  project: "demo",
  reports: DEFAULT_REPORTS,
  attachments: "failures-only",
  maxAttachmentBytes: 1e6,
  maxPayloadBytes: 4.5 * 1024 * 1024,
  cwd,
  env: { GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "42", GITHUB_RUN_ATTEMPT: "1", GITHUB_JOB: "tests", GITHUB_REF_NAME: "main", GITHUB_SHA: "abc" },
  ...extra,
});

describe("bout en bout : reporter → ingestion qa-hub (PGlite)", () => {
  let client: PGlite;
  let db: QaHubDb;
  let ingestFetch: typeof fetch;

  beforeEach(async () => {
    client = new PGlite();
    const pg = drizzle({ client, schema });
    await migrate(pg, { migrationsFolder: MIGRATIONS_FOLDER });
    db = pg as unknown as QaHubDb;
    const handlers = createIngestHandlers({
      db,
      config: defineConfig({ tracker: { type: "github" }, projects: [{ slug: "demo", label: "Démo", repo: "acme/demo" }] }),
      env: { QA_HUB_INGEST_SECRET_DEMO: "secret" },
    });
    ingestFetch = async (input, init) => {
      const request = new Request(input, init);
      return new URL(request.url).pathname.endsWith("/runs") ? handlers.runs(request) : handlers.quality(request);
    };
  });

  afterEach(() => client.close());

  it("envoie le run Playwright + Vitest et la couverture, que qa-hub enregistre", async () => {
    const logs: string[] = [];
    const outcome = await report(options(workspace()), { fetch: ingestFetch, sleep: noSleep, log: (m) => logs.push(m), warn: () => {} });

    expect(succeeded(outcome)).toBe(true);
    expect(outcome.run?.result).toMatchObject({ status: 201, body: { created: true, results: 14, issueLinks: 3 } });
    expect(outcome.quality?.result).toMatchObject({ status: 201, body: { snapshots: 1 } });
    expect(logs[0]).toMatch(/run 42-1-tests \(14 résultats\) : HTTP 201/);

    const repos = createRepositories(db);
    const { items } = await repos.runs.list({ projectSlug: "demo" });
    expect(items[0]).toMatchObject({ provider: "github", externalRunId: "42-1-tests", branch: "main", total: 14, flaky: 2 });
    const issues = await repos.issues.list({ projectSlug: "demo" });
    expect(issues.map((i) => i.issue.externalId).sort()).toEqual(["12", "34", "7"]);
  });

  it("rejouer le même job remplace le run au lieu de le dupliquer", async () => {
    const cwd = workspace();
    await report(options(cwd), { fetch: ingestFetch, sleep: noSleep, log: () => {} });
    const again = await report(options(cwd), { fetch: ingestFetch, sleep: noSleep, log: () => {} });
    expect(again.run?.result?.body).toMatchObject({ created: false });
    expect((await createRepositories(db).runs.list({ projectSlug: "demo" })).items).toHaveLength(1);
  });

  it("un mauvais jeton est rapporté sans exception ni relance", async () => {
    const outcome = await report(options(workspace(), { token: "faux" }), { fetch: ingestFetch, sleep: noSleep, log: () => {} });
    expect(outcome.run?.result).toMatchObject({ ok: false, status: 401, attempts: 1 });
    expect(succeeded(outcome)).toBe(false);
  });
});

describe("report sans serveur", () => {
  it("n'envoie rien sans URL, jeton ou projet", async () => {
    const cwd = workspace();
    expect((await report(options(cwd, { url: undefined }))).skipped).toMatch(/QA_HUB_URL/);
    expect((await report(options(cwd, { token: undefined }))).skipped).toMatch(/QA_HUB_TOKEN/);
    expect((await report(options(cwd, { project: undefined }))).skipped).toMatch(/projet/);
  });

  it("n'envoie rien quand aucun rapport n'existe", async () => {
    const empty = mkdtempSync(path.join(tmpdir(), "qa-hub-vide-"));
    expect((await report(options(empty))).skipped).toBe("aucun rapport trouvé");
  });

  it("ignore un rapport illisible et envoie le reste", async () => {
    const warnings: string[] = [];
    const calls: string[] = [];
    const fake: typeof fetch = async (input) => {
      calls.push(String(input));
      return Response.json({ ok: true }, { status: 201 });
    };
    const cwd = workspace({ playwright: "{ pas du json" });
    const outcome = await report(options(cwd), { fetch: fake, sleep: noSleep, log: () => {}, warn: (m) => warnings.push(m) });
    expect(warnings.some((w) => w.includes("JSON invalide"))).toBe(true);
    expect(outcome.run?.payload.results).toHaveLength(4);
    expect(calls).toEqual(["https://qa.example.com/api/ingest/runs", "https://qa.example.com/api/ingest/quality"]);
  });

  it("en essai à blanc, écrit les payloads sans rien envoyer (jeton facultatif)", async () => {
    const cwd = workspace();
    const outcome = await report(options(cwd, { url: undefined, token: undefined, dryRun: "out/payload.json" }), {
      fetch: async () => {
        throw new Error("ne doit pas être appelé");
      },
      log: () => {},
    });
    const written = JSON.parse(readFileSync(path.join(cwd, "out/payload.json"), "utf8"));
    expect(written.run.results).toHaveLength(14);
    expect(written.quality.reports[0]).toMatchObject({ reportType: "coverage", coveragePct: 81.5 });
    expect(outcome.run?.result).toBeUndefined();
  });
});

describe("envoi", () => {
  it("réessaie sur erreur réseau et 5xx, puis abandonne sans lever", async () => {
    let calls = 0;
    const flaky: typeof fetch = async () => {
      calls++;
      if (calls === 1) throw new Error("ECONNRESET");
      if (calls === 2) return new Response("indisponible", { status: 503 });
      return Response.json({ ok: true }, { status: 201 });
    };
    expect(await postJson("https://x/api", "t", {}, { fetch: flaky, sleep: noSleep })).toMatchObject({ ok: true, status: 201, attempts: 3 });

    const down: typeof fetch = async () => {
      throw new Error("ENOTFOUND");
    };
    expect(await postJson("https://x/api", "t", {}, { fetch: down, sleep: noSleep })).toMatchObject({
      ok: false,
      status: null,
      attempts: 3,
      error: "ENOTFOUND",
    });
  });

  it("ne réessaie pas une erreur 4xx autre que 429", async () => {
    let calls = 0;
    const invalid: typeof fetch = async () => {
      calls++;
      return Response.json({ ok: false }, { status: 422 });
    };
    expect(await postJson("https://x/api", "t", {}, { fetch: invalid, sleep: noSleep })).toMatchObject({ status: 422, attempts: 1 });
    expect(calls).toBe(1);
  });

  it("envoie le jeton en Bearer", async () => {
    let auth: string | null = null;
    await postJson("https://x/api", "s3cret", { a: 1 }, {
      fetch: async (_, init) => {
        auth = new Headers(init?.headers).get("authorization");
        return Response.json({}, { status: 201 });
      },
    });
    expect(auth).toBe("Bearer s3cret");
  });
});
