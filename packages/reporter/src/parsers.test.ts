import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { qualityPayloadSchema, runPayloadSchema } from "@anassasrir/qa-hub-core/ingest";
import { describe, expect, it } from "vitest";
import playwrightReport from "../fixtures/playwright.json" with { type: "json" };
import vitestReport from "../fixtures/vitest.json" with { type: "json" };
import { detectCi } from "./ci";
import { fitPayload, type RunPayload } from "./payload";
import { parsePlaywright, type PlaywrightReport } from "./playwright";
import { parseAudit, parseCoverage, parseEslint, parseTypecheck } from "./quality";
import { parseVitest } from "./vitest";

// Les rapports de référence ont été produits depuis `/repo` (voir scripts/generate-fixtures.ts).
const cwd = "/repo";
const pw = () => parsePlaywright(playwrightReport as PlaywrightReport, { cwd, attachments: "failures-only", maxAttachmentBytes: 1024 });

describe("rapport Playwright", () => {
  it("produit un résultat par test et par projet de navigateur, titres et fichiers stables", () => {
    const { results, startedAt } = pw();
    expect(results).toHaveLength(10);
    expect(new Set(results.map((r) => r.browserProject))).toEqual(new Set(["chromium", "Mobile Safari"]));
    expect(new Set(results.map((r) => r.file))).toEqual(new Set(["e2e/panier.spec.ts"]));
    expect(new Set(results.map((r) => r.title))).toEqual(
      new Set(["accueil s'affiche", "paiement par virement", "Panier › ajoute un article", "Panier › calcule le total", "Panier › vide le panier @issue:34"]),
    );
    expect(startedAt).toBeInstanceOf(Date);
  });

  it("garde chaque tentative, avec l'erreur, les étapes imbriquées et les pièces jointes des échecs", () => {
    const total = pw().results.find((r) => r.title === "Panier › calcule le total" && r.browserProject === "chromium")!;
    expect(total).toMatchObject({ status: "unexpected", retries: 1, suite: "Panier", tags: ["@bug:12", "@regression"] });
    expect(total.attempts.map((a) => [a.attempt, a.status])).toEqual([
      [0, "failed"],
      [1, "failed"],
    ]);
    // Codes couleur conservés tels quels : qa-hub les retire à l'ingestion.
    // eslint-disable-next-line no-control-regex
    expect(total.attempts[0]!.errorMessage!.replace(/\u001b\[[0-9;]*m/g, "")).toContain('Expected: "Total : 42,00 €"');
    expect(total.attempts[0]!.steps.map((s) => s.title)).toContain("lire le total");
    // Le journal est dans le rapport (body) ; la capture, sur disque, n'existe plus ici : ignorée.
    expect(total.attempts[0]!.attachments.map((a) => a.name)).toEqual(["journal"]);
    expect(Buffer.from(total.attempts[0]!.attachments[0]!.body, "base64").toString()).toBe("total affiché : 0,00 €");

    const added = pw().results.find((r) => r.title === "Panier › ajoute un article")!;
    expect(added.attempts[0]!.steps.map((s) => [s.title, s.depth])).toEqual(
      expect.arrayContaining([
        ["ouvrir le panier", expect.any(Number)],
        ["charger la page", expect.any(Number)],
      ]),
    );
    const open = added.attempts[0]!.steps.find((s) => s.title === "ouvrir le panier")!;
    const load = added.attempts[0]!.steps.find((s) => s.title === "charger la page")!;
    expect(load.depth).toBe(open.depth + 1);
    expect(added.attempts[0]!.attachments).toEqual([]);
  });

  it("remet le @ des tags et conserve les instables et les ignorés", () => {
    const { results } = pw();
    expect(results.find((r) => r.title.startsWith("Panier › ajoute"))?.tags).toEqual(["@smoke"]);
    expect(results.filter((r) => r.status === "flaky")).toHaveLength(2);
    expect(results.filter((r) => r.status === "skipped")).toHaveLength(2);
  });

  it("lit une pièce jointe sur disque sous la taille maximale, en ignore une trop lourde", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "qa-hub-"));
    const small = path.join(dir, "petit.png");
    const big = path.join(dir, "gros.png");
    writeFileSync(small, "abc");
    writeFileSync(big, Buffer.alloc(2048));
    const warnings: string[] = [];
    const report: PlaywrightReport = {
      suites: [
        {
          title: "a.spec.ts",
          file: "a.spec.ts",
          specs: [
            {
              title: "t",
              file: "a.spec.ts",
              tests: [
                {
                  projectName: "chromium",
                  status: "unexpected",
                  results: [
                    {
                      retry: 0,
                      status: "failed",
                      duration: 1,
                      attachments: [
                        { name: "petit", contentType: "image/png", path: small },
                        { name: "gros", contentType: "image/png", path: big },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const [result] = parsePlaywright(report, { cwd: dir, attachments: "all", maxAttachmentBytes: 1024, warn: (m) => warnings.push(m) }).results;
    expect(result!.attempts[0]!.attachments.map((a) => a.name)).toEqual(["petit"]);
    expect(warnings[0]).toMatch(/trop lourde/);
  });

  it("n'inclut aucune pièce jointe en mode « none »", () => {
    const { results } = parsePlaywright(playwrightReport as PlaywrightReport, { cwd, attachments: "none", maxAttachmentBytes: 1e6 });
    expect(results.flatMap((r) => r.attempts.flatMap((a) => a.attachments))).toEqual([]);
  });
});

describe("rapport Vitest", () => {
  it("produit un résultat par test, avec le chemin describe › test et l'erreur", () => {
    const { results, durationMs } = parseVitest(vitestReport, { cwd });
    expect(results.map((r) => [r.file, r.title, r.status])).toEqual([
      ["src/prix.test.ts", "prix › arrondit au centime", "passed"],
      ["src/prix.test.ts", "prix › TVA › applique 20 % @bug:7", "failed"],
      ["src/prix.test.ts", "prix › TVA › gère le taux réduit", "todo"],
      ["src/prix.test.ts", "prix › convertit les devises", "skipped"],
    ]);
    expect(results[1]!.attempts[0]!.errorMessage).toMatch(/expected 120 to be 121/);
    expect(results[1]!.suite).toBe("prix › TVA");
    expect(durationMs).toBeGreaterThanOrEqual(0);
  });
});

describe("contrat avec l'ingestion qa-hub", () => {
  it("le run construit depuis les vrais rapports est accepté par le schéma du core", () => {
    const run: RunPayload = {
      schemaVersion: 1,
      project: "demo",
      provider: "github",
      externalRunId: "1-1-e2e",
      source: "ci",
      startedAt: new Date().toISOString(),
      durationMs: 1,
      results: [...pw().results, ...parseVitest(vitestReport, { cwd }).results],
    };
    const parsed = runPayloadSchema.safeParse(run);
    expect(parsed.success, JSON.stringify(parsed.error?.issues.slice(0, 3))).toBe(true);
    expect(new Set(parsed.data!.results.map((r) => r.status))).toEqual(new Set(["passed", "failed", "flaky", "skipped"]));
  });

  it("les mesures de qualité sont acceptées par le schéma du core", () => {
    const parsed = qualityPayloadSchema.safeParse({
      schemaVersion: 1,
      project: "demo",
      measuredAt: new Date().toISOString(),
      reports: [
        parseCoverage({ total: { lines: { pct: 81.5 }, branches: { pct: 70 } } }),
        parseEslint([{ errorCount: 1, warningCount: 2, messages: [{ ruleId: "no-console" }] }]),
        parseAudit({ metadata: { vulnerabilities: { critical: 0, high: 1, moderate: 2, low: 3, info: 1 } } }),
        parseTypecheck("a.ts(1,1): error TS2322: …\nb.ts(2,2): error TS2345: …"),
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

describe("mesures de qualité", () => {
  it("lit la couverture des lignes, sinon des instructions", () => {
    expect(parseCoverage({ total: { lines: { pct: 81.5 }, branches: { pct: 70 } } })).toMatchObject({
      coveragePct: 81.5,
      details: { lines: 81.5, branches: 70 },
    });
    expect(parseCoverage({ total: { statements: { pct: 60 } } })?.coveragePct).toBe(60);
    expect(parseCoverage({})).toBeNull();
  });

  it("additionne ESLint, lit l'audit et compte les erreurs tsc", () => {
    expect(parseEslint([{ errorCount: 1, warningCount: 2, messages: [{ ruleId: "a" }, { ruleId: "a" }, { ruleId: null }] }, { errorCount: 0, warningCount: 1 }])).toMatchObject({
      errors: 1,
      warnings: 3,
      details: { files: 2, topRules: { a: 2 } },
    });
    expect(parseEslint({})).toBeNull();
    expect(parseAudit({ metadata: { vulnerabilities: { critical: 1, high: 2, moderate: 3, low: 4, info: 1 } } })).toMatchObject({
      vulnCritical: 1,
      vulnHigh: 2,
      vulnModerate: 3,
      vulnLow: 5,
    });
    expect(parseTypecheck("Found 0 errors.").errors).toBe(0);
    expect(parseTypecheck("x.ts(1,2): error TS2322: a\ny.ts(3,4): error TS7006: b").errors).toBe(2);
  });
});

describe("détection de la CI", () => {
  it("GitHub Actions : run, tentative et job, branche source d'une PR, URL", () => {
    expect(
      detectCi({
        GITHUB_ACTIONS: "true",
        GITHUB_RUN_ID: "42",
        GITHUB_RUN_ATTEMPT: "2",
        GITHUB_JOB: "e2e",
        GITHUB_REPOSITORY: "acme/shop",
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REF_NAME: "12/merge",
        GITHUB_HEAD_REF: "feat/panier",
        GITHUB_SHA: "abc",
        GITHUB_EVENT_NAME: "pull_request",
      }),
    ).toEqual({
      provider: "github",
      externalRunId: "42-2-e2e",
      runUrl: "https://github.com/acme/shop/actions/runs/42",
      branch: "feat/panier",
      commitSha: "abc",
      source: "ci",
    });
    expect(detectCi({ GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "1", GITHUB_REF_NAME: "main", GITHUB_EVENT_NAME: "schedule" })).toMatchObject({
      branch: "main",
      source: "schedule",
    });
  });

  it("GitLab CI et Azure Pipelines", () => {
    expect(
      detectCi({
        GITLAB_CI: "true",
        CI_PIPELINE_ID: "9",
        CI_JOB_NAME: "test",
        CI_JOB_URL: "https://gitlab.example.com/j/1",
        CI_COMMIT_REF_NAME: "main",
        CI_COMMIT_SHA: "def",
        CI_PIPELINE_SOURCE: "schedule",
      }),
    ).toEqual({ provider: "gitlab", externalRunId: "9-test", runUrl: "https://gitlab.example.com/j/1", branch: "main", commitSha: "def", source: "schedule" });
    expect(
      detectCi({
        TF_BUILD: "True",
        BUILD_BUILDID: "77",
        SYSTEM_JOBATTEMPT: "1",
        SYSTEM_JOBNAME: "Tests",
        SYSTEM_COLLECTIONURI: "https://dev.azure.com/acme/",
        SYSTEM_TEAMPROJECT: "Shop App",
        BUILD_SOURCEBRANCH: "refs/heads/main",
        BUILD_SOURCEVERSION: "123",
        BUILD_REASON: "IndividualCI",
      }),
    ).toEqual({
      provider: "azure",
      externalRunId: "77-1-Tests",
      runUrl: "https://dev.azure.com/acme/Shop%20App/_build/results?buildId=77",
      branch: "main",
      commitSha: "123",
      source: "ci",
    });
  });

  it("en local, et avec les surcharges QA_HUB_*", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    expect(detectCi({}, now)).toEqual({ provider: "local", externalRunId: "local-2026-12-09T10-00-00-000Z", source: "local" });
    expect(
      detectCi({ GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "1", QA_HUB_RUN_ID: "custom", QA_HUB_RUN_SUFFIX: "shard-2", QA_HUB_BRANCH: "x" }),
    ).toMatchObject({ externalRunId: "custom-shard-2", branch: "x" });
  });
});

describe("taille du payload", () => {
  it("retire d'abord les pièces jointes les plus lourdes, puis les étapes, jamais les résultats", () => {
    const run: RunPayload = {
      schemaVersion: 1,
      project: "demo",
      provider: "local",
      externalRunId: "x",
      source: "local",
      startedAt: new Date().toISOString(),
      durationMs: 0,
      results: [
        {
          file: "a",
          title: "t",
          status: "failed",
          durationMs: 0,
          retries: 0,
          tags: [],
          attempts: [
            {
              attempt: 0,
              status: "failed",
              durationMs: 0,
              steps: Array.from({ length: 50 }, (_, i) => ({ title: `étape ${i}`, depth: 0, durationMs: 0 })),
              attachments: [
                { name: "gros", contentType: "image/png", body: "A".repeat(5000) },
                { name: "petit", contentType: "image/png", body: "A".repeat(500) },
              ],
            },
          ],
        },
      ],
    };
    expect(fitPayload(structuredClone(run), 1e6)).toEqual({ droppedAttachments: 0, droppedSteps: false });

    const medium = structuredClone(run);
    expect(fitPayload(medium, 3500)).toEqual({ droppedAttachments: 1, droppedSteps: false });
    expect(medium.results[0]!.attempts[0]!.attachments.map((a) => a.name)).toEqual(["petit"]);

    const tiny = structuredClone(run);
    expect(fitPayload(tiny, 300)).toEqual({ droppedAttachments: 2, droppedSteps: true });
    expect(tiny.results).toHaveLength(1);
  });
});
