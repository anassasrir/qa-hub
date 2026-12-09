import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { QaHubDb } from "../client";
import { createTestDb } from "../test-db";
import { issueKey, issueRepository, syncStateRepository, type IssueInput } from "./issues";
import { projectRepository } from "./projects";
import { runRepository } from "./runs";

let db: QaHubDb;
let close: () => Promise<void>;
let issues: ReturnType<typeof issueRepository>;
let caseIds: number[];

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  issues = issueRepository(db);
  await projectRepository(db).syncFromConfig([{ slug: "shop", label: "Boutique", archived: false }]);
  const { testCaseIds } = await runRepository(db).save({
    projectSlug: "shop",
    provider: "github",
    externalRunId: "1",
    startedAt: new Date("2026-12-01T00:00:00Z"),
    results: [
      { file: "a.spec.ts", title: "un", status: "failed" },
      { file: "a.spec.ts", title: "deux", status: "passed" },
    ],
  });
  caseIds = [...testCaseIds.values()];
});

afterEach(() => close());

const bug = (id: string, overrides: Partial<IssueInput> = {}): IssueInput => ({
  trackerType: "github",
  externalId: id,
  projectSlug: "shop",
  title: `Bug ${id}`,
  rawStatus: "open",
  statusCategory: "todo",
  url: `https://github.com/acme/shop/issues/${id}`,
  createdAt: new Date("2026-12-01T00:00:00Z"),
  ...overrides,
});

describe("issueRepository", () => {
  it("crée puis met à jour un ticket par (tracker, identifiant)", async () => {
    const first = await issues.upsert([bug("12")]);
    const second = await issues.upsert([
      bug("12", { statusCategory: "done", rawStatus: "closed", resolvedAt: new Date("2026-12-02T00:00:00Z"), title: null }),
    ]);
    expect(second.get(issueKey("github", "12"))).toBe(first.get(issueKey("github", "12")));

    const [row] = await issues.list();
    expect(row?.issue).toMatchObject({ statusCategory: "done", rawStatus: "closed", title: "Bug 12" });
  });

  it("ensure crée les tickets manquants sans toucher aux existants", async () => {
    const synced = await issues.upsert([bug("12", { statusCategory: "done", title: "Synchronisé" })]);
    const ref = (id: string) => ({ trackerType: "github" as const, externalId: id, projectSlug: "shop", url: `u/${id}` });
    const ids = await issues.ensure([ref("12"), ref("99"), ref("99")]);

    expect(ids.get(issueKey("github", "12"))).toBe(synced.get(issueKey("github", "12")));
    const rows = await issues.list();
    expect(rows.map((r) => [r.issue.externalId, r.issue.statusCategory, r.issue.title])).toEqual(
      expect.arrayContaining([
        ["12", "done", "Synchronisé"],
        ["99", "todo", null],
      ]),
    );
  });

  it("garde les tickets de trackers différents séparés", async () => {
    const ids = await issues.upsert([bug("12"), bug("12", { trackerType: "jira", url: "https://jira.example.com/browse/12" })]);
    expect(ids.size).toBe(2);
  });

  it("refuse un type de tracker ou un statut inconnu", async () => {
    await expect(issues.upsert([bug("1", { statusCategory: "blocked" as never })])).rejects.toThrow();
    await expect(issues.upsert([bug("1", { trackerType: "bugzilla" as never })])).rejects.toThrow();
  });

  it("lie tests et tickets sans doublon, et recalcule les liens issus des tags", async () => {
    const ids = await issues.upsert([bug("12"), bug("13")]);
    const b12 = ids.get(issueKey("github", "12"))!;
    const b13 = ids.get(issueKey("github", "13"))!;
    const [un, deux] = caseIds as [number, number];

    await issues.link([
      { testCaseId: un, issueId: b12 },
      { testCaseId: un, issueId: b12 },
      { testCaseId: deux, issueId: b12 },
      { testCaseId: un, issueId: b13, source: "manual", kind: "story" },
    ]);
    expect((await issues.list()).map((r) => [r.issue.externalId, r.linkedTests])).toEqual([
      ["13", 1],
      ["12", 2],
    ]);
    expect((await issues.testsForIssue(b12)).map((t) => t.title).sort()).toEqual(["deux", "un"]);

    await issues.unlinkTagged([un]);
    const remaining = await issues.forTestCase(un);
    expect(remaining.map((l) => [l.issue.externalId, l.source, l.kind])).toEqual([["13", "manual", "story"]]);
  });

  it("filtre par projet, statut et nature", async () => {
    await issues.upsert([
      bug("1"),
      bug("2", { statusCategory: "in_progress" }),
      bug("3", { isBug: false }),
      bug("4", { projectSlug: null }),
    ]);
    const open = await issues.list({ projectSlug: "shop", statusCategory: "todo", bugsOnly: true });
    expect(open.map((r) => r.issue.externalId)).toEqual(["1"]);
  });

  it("calcule les bugs ouverts, résolus et le MTTR", async () => {
    await issues.upsert([
      bug("1"),
      bug("2", { statusCategory: "done", resolvedAt: new Date("2026-12-01T10:00:00Z") }),
      bug("3", { statusCategory: "done", resolvedAt: new Date("2026-12-02T02:00:00Z") }),
      bug("4", { statusCategory: "done", resolvedAt: new Date("2026-12-01T05:00:00Z"), isBug: false }),
    ]);
    const metrics = await issues.bugMetrics("shop", new Date("2026-11-01T00:00:00Z"));
    expect(metrics).toEqual({ open: 1, resolved: 2, mttrHours: 18 });

    const none = await issues.bugMetrics("shop", new Date("2027-01-01T00:00:00Z"));
    expect(none).toEqual({ open: 1, resolved: 0, mttrHours: null });
  });
});

describe("syncStateRepository", () => {
  it("garde le dernier curseur par source", async () => {
    const state = syncStateRepository(db);
    expect(await state.get("tracker:github:shop")).toBeNull();
    await state.set("tracker:github:shop", "2026-12-01");
    await state.set("tracker:github:shop", "2026-12-02");
    expect((await state.get("tracker:github:shop"))?.cursor).toBe("2026-12-02");
    // L'ingestion tient aussi son curseur par projet.
    expect((await state.get("ingest:shop"))?.cursor).toBe("1");
  });
});
