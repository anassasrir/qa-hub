import { count, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { QaHubDb } from "../client";
import { attachments, testAttempts, testCases, testResults, testRuns, testSteps } from "../schema";
import { createTestDb } from "../test-db";
import { projectRepository } from "./projects";
import { decodeRunCursor, runRepository, type RunInput } from "./runs";

let db: QaHubDb;
let close: () => Promise<void>;
let runs: ReturnType<typeof runRepository>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  runs = runRepository(db);
  await projectRepository(db).syncFromConfig([
    { slug: "shop", label: "Boutique", archived: false },
    { slug: "blog", label: "Blog", archived: false },
  ]);
});

afterEach(() => close());

function run(overrides: Partial<RunInput> = {}): RunInput {
  return {
    projectSlug: "shop",
    provider: "github",
    externalRunId: "1001",
    branch: "main",
    environment: "staging",
    startedAt: new Date("2026-12-01T10:00:00Z"),
    durationMs: 60_000,
    results: [
      {
        file: "e2e/cart.spec.ts",
        title: "Panier › ajoute un article",
        status: "passed",
        browserProject: "chromium",
        durationMs: 1200,
        tags: ["@smoke"],
        attempts: [{ attempt: 0, status: "passed", durationMs: 1200, steps: [{ title: "ouvrir" }, { title: "cliquer", depth: 1 }] }],
      },
      {
        file: "e2e/cart.spec.ts",
        title: "Panier › ajoute un article",
        status: "failed",
        browserProject: "webkit",
        attempts: [
          {
            attempt: 0,
            status: "failed",
            errorMessage: "Expected 1, received 0",
            attachments: [{ name: "screenshot", contentType: "image/png", storageKey: "shop/1001/a.png", sizeBytes: 10 }],
          },
          { attempt: 1, status: "failed", errorMessage: "Expected 1, received 0" },
        ],
        retries: 1,
      },
      { file: "e2e/login.spec.ts", title: "Connexion", status: "flaky", browserProject: "chromium" },
      { file: "e2e/login.spec.ts", title: "Déconnexion", status: "skipped", browserProject: "chromium" },
    ],
    ...overrides,
  };
}

async function tableCounts() {
  const n = async (table: PgTable) =>
    (await db.select({ n: count() }).from(table))[0]?.n ?? 0;
  return {
    runs: await n(testRuns),
    cases: await n(testCases),
    results: await n(testResults),
    attempts: await n(testAttempts),
    steps: await n(testSteps),
    attachments: await n(attachments),
  };
}

describe("runRepository.save", () => {
  it("enregistre le run, ses totaux et toute la hiérarchie", async () => {
    const outcome = await runs.save(run());
    expect(outcome.created).toBe(true);
    expect(outcome.testCaseIds.size).toBe(3);

    const [saved] = await db.select().from(testRuns);
    expect(saved).toMatchObject({ total: 4, passed: 1, failed: 1, flaky: 1, skipped: 1, source: "ci" });
    expect(await tableCounts()).toEqual({ runs: 1, cases: 3, results: 4, attempts: 3, steps: 2, attachments: 1 });
  });

  it("est idempotent : rejouer le même run ne crée aucun doublon", async () => {
    const first = await runs.save(run());
    const before = await tableCounts();
    const second = await runs.save(run());

    expect(second.created).toBe(false);
    expect(second.runId).toBe(first.runId);
    expect(await tableCounts()).toEqual(before);
  });

  it("remplace les résultats d'un run rejoué, mais garde les cas de test connus", async () => {
    await runs.save(run());
    await runs.save(run({ results: [{ file: "e2e/login.spec.ts", title: "Connexion", status: "passed" }] }));

    const counts = await tableCounts();
    expect(counts).toMatchObject({ runs: 1, cases: 3, results: 1, attempts: 0, steps: 0, attachments: 0 });
    const [saved] = await db.select().from(testRuns);
    expect(saved).toMatchObject({ total: 1, passed: 1, failed: 0 });
  });

  it("garde des runs distincts quand deux projets partagent le même run CI", async () => {
    await runs.save(run());
    await runs.save(run({ projectSlug: "blog" }));
    expect((await tableCounts()).runs).toBe(2);
  });

  it("refuse un résultat en double (même test, même projet de navigateur)", async () => {
    const dup = run();
    dup.results.push({ ...dup.results[0]! });
    await expect(runs.save(dup)).rejects.toThrow(/en double/);
    expect((await tableCounts()).runs).toBe(0);
  });

  it("refuse un projet inconnu et n'écrit rien", async () => {
    await expect(runs.save(run({ projectSlug: "inconnu" }))).rejects.toThrow();
    expect(await tableCounts()).toMatchObject({ runs: 0, cases: 0 });
  });

  it("élargit la période d'observation d'un test quand un run plus ancien arrive", async () => {
    await runs.save(run());
    await runs.save(run({ externalRunId: "999", startedAt: new Date("2026-11-01T10:00:00Z") }));
    const [connexion] = await db
      .select()
      .from(testCases)
      .where(sql`${testCases.title} = 'Connexion'`);
    expect(connexion?.firstSeenAt.toISOString()).toBe("2026-11-01T10:00:00.000Z");
    expect(connexion?.lastSeenAt.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });

  it("rejette un statut hors liste (contrainte CHECK)", async () => {
    await runs.save(run());
    await expect(db.execute(sql`UPDATE test_results SET status = 'ok'`)).rejects.toThrow();
  });
});

describe("runRepository.list", () => {
  beforeEach(async () => {
    for (let i = 0; i < 5; i++) {
      await runs.save(
        run({
          externalRunId: `r${i}`,
          branch: i % 2 ? "feat/x" : "main",
          startedAt: new Date(Date.UTC(2026, 11, 1 + i)),
          results: [],
        }),
      );
    }
    // Même instant que r4 : départagé par l'id.
    await runs.save(run({ externalRunId: "r5", startedAt: new Date(Date.UTC(2026, 11, 5)), results: [] }));
  });

  it("pagine du plus récent au plus ancien sans perdre ni répéter de run", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await runs.list({ projectSlug: "shop", limit: 2, cursor });
      seen.push(...page.items.map((r) => r.externalRunId));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(["r5", "r4", "r3", "r2", "r1", "r0"]);
  });

  it("filtre par branche", async () => {
    const page = await runs.list({ projectSlug: "shop", branch: "feat/x" });
    expect(page.items.map((r) => r.externalRunId)).toEqual(["r3", "r1"]);
    expect(page.nextCursor).toBeNull();
  });

  it("refuse un curseur invalide", () => {
    expect(() => decodeRunCursor("n'importe quoi")).toThrow(/Curseur/);
  });
});

describe("runRepository.get / resultDetails / history / flaky", () => {
  it("renvoie un run avec ses résultats, puis les tentatives au clic", async () => {
    const { runId } = await runs.save(run());
    const detail = await runs.get(runId);
    expect(detail?.results).toHaveLength(4);
    const failed = detail!.results.find((r) => r.status === "failed")!;
    expect(failed).toMatchObject({ file: "e2e/cart.spec.ts", browserProject: "webkit", retries: 1 });

    const attempts = await runs.resultDetails(failed.id);
    expect(attempts.map((a) => a.attempt)).toEqual([0, 1]);
    expect(attempts[0]?.attachments[0]?.storageKey).toBe("shop/1001/a.png");

    const passed = detail!.results.find((r) => r.status === "passed")!;
    const [withSteps] = await runs.resultDetails(passed.id);
    expect(withSteps?.steps.map((s) => [s.title, s.depth])).toEqual([
      ["ouvrir", 0],
      ["cliquer", 1],
    ]);
    expect(await runs.get(999_999)).toBeNull();
  });

  it("charge les résultats de plusieurs runs et leurs tentatives en lot", async () => {
    const a = await runs.save(run({ externalRunId: "a" }));
    const b = await runs.save(run({ externalRunId: "b" }));
    const results = await runs.results([a.runId, b.runId]);
    expect(results.filter((r) => r.runId === a.runId)).toHaveLength(4);
    expect(results.filter((r) => r.runId === b.runId)).toHaveLength(4);
    expect(await runs.results([])).toEqual([]);

    const byResult = await runs.attempts(results.map((r) => r.id));
    const failed = results.find((r) => r.runId === b.runId && r.status === "failed")!;
    expect(byResult.get(failed.id)?.map((x) => x.attempt)).toEqual([0, 1]);
    expect(byResult.get(failed.id)?.[0]?.attachments).toHaveLength(1);
    expect((await runs.attempts([])).size).toBe(0);
  });

  it("liste les cas de test récents d'un projet avec leur dernier résultat", async () => {
    await runs.save(run({ externalRunId: "old", startedAt: new Date("2026-11-01T00:00:00Z") }));
    await runs.save(
      run({
        externalRunId: "new",
        startedAt: new Date("2026-12-02T00:00:00Z"),
        results: [
          { file: "e2e/login.spec.ts", title: "Connexion", status: "passed", browserProject: "chromium", tags: ["@auth"] },
          { file: "e2e/login.spec.ts", title: "Déconnexion", status: "skipped", browserProject: "chromium" },
        ],
      }),
    );
    const cases = await runs.testCases("shop", new Date("2026-11-15T00:00:00Z"));
    // Le panier n'a pas été vu depuis le 15 novembre : il sort du plan.
    expect(cases.map((c) => [c.title, c.lastStatus, c.tags])).toEqual([
      ["Connexion", "passed", ["@auth"]],
      ["Déconnexion", "skipped", []],
    ]);
    expect(await runs.testCases("autre", new Date(0))).toEqual([]);
  });

  it("donne l'historique d'un test, du plus récent au plus ancien", async () => {
    await runs.save(run({ externalRunId: "a", startedAt: new Date("2026-12-01T00:00:00Z") }));
    const { testCaseIds } = await runs.save(
      run({ externalRunId: "b", startedAt: new Date("2026-12-02T00:00:00Z") }),
    );
    const login = testCaseIds.get("e2e/login.spec.ts\u0000Connexion")!;
    const history = await runs.history(login);
    expect(history.map((h) => h.startedAt.toISOString())).toEqual([
      "2026-12-02T00:00:00.000Z",
      "2026-12-01T00:00:00.000Z",
    ]);
  });

  it("repère les tests instables sur la fenêtre demandée", async () => {
    const base = { file: "e2e/a.spec.ts", browserProject: "chromium" } as const;
    const statuses = ["passed", "failed", "passed"] as const;
    for (const [i, status] of statuses.entries()) {
      await runs.save(
        run({
          externalRunId: `w${i}`,
          startedAt: new Date(Date.UTC(2026, 11, 1 + i)),
          results: [
            { ...base, title: "instable", status },
            { ...base, title: "stable", status: "passed" },
            { ...base, title: "cassé", status: "failed" },
          ],
        }),
      );
    }
    const flaky = await runs.flaky("shop", new Date("2026-11-01T00:00:00Z"));
    expect(flaky.map((f) => f.title)).toEqual(["instable"]);
    expect(flaky[0]).toMatchObject({ executions: 3, passed: 2, failed: 1, flaky: 0 });
    expect(flaky[0]?.rate).toBeCloseTo(1 / 3);

    expect(await runs.flaky("shop", new Date("2026-12-03T00:00:00Z"))).toEqual([]);
  });
});
