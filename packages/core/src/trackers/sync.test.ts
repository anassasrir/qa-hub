import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineConfig, type QaHubConfigInput } from "../config";
import type { QaHubDb } from "../db/client";
import { issueRepository, syncStateRepository } from "../db/repositories/issues";
import { createTestDb } from "../db/test-db";
import { createFakeGithub } from "./fake-github";
import { createTrackerSyncHandler, syncTrackers } from "./sync";

let db: QaHubDb;
let close: () => Promise<void>;
let fake: ReturnType<typeof createFakeGithub>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  fake = createFakeGithub();
});

afterEach(() => close());

const config = (overrides: Partial<QaHubConfigInput> = {}) =>
  defineConfig({
    tracker: { type: "github" },
    projects: [
      { slug: "shop", label: "Boutique", repo: "acme/shop" },
      { slug: "shop-admin", label: "Back-office", repo: "acme/shop" },
      { slug: "blog", label: "Blog", repo: "acme/blog", tracker: { type: "jira", baseUrl: "https://acme.atlassian.net" } },
    ],
    ...overrides,
  });

describe("syncTrackers", () => {
  it("lit chaque dépôt une fois, rattache ses tickets au premier projet et ignore les trackers « liens »", async () => {
    const reports = await syncTrackers({ db, config: config(), fetch: fake.fetch, env: {} });

    expect(reports).toEqual([
      { source: "tracker:github:acme/shop", projects: ["shop", "shop-admin"], synced: 4, cursor: "2026-12-05T10:00:00.000Z" },
    ]);
    const rows = await issueRepository(db).list();
    expect(rows.map((r) => [r.issue.externalId, r.issue.projectSlug, r.issue.statusCategory])).toEqual(
      expect.arrayContaining([
        ["12", "shop", "todo"],
        ["15", "shop", "in_progress"],
        ["16", "shop", "done"],
      ]),
    );
    expect(await issueRepository(db).bugMetrics("shop", new Date("2026-11-01"))).toMatchObject({ open: 2, resolved: 1 });
  });

  it("reprend au dernier curseur et met à jour les tickets modifiés", async () => {
    await syncTrackers({ db, config: config(), fetch: fake.fetch, env: {} });
    fake.update(12, { state: "closed", state_reason: "completed", closed_at: "2026-12-06T09:00:00Z", updated_at: "2026-12-06T09:00:00Z" });
    fake.calls.length = 0;

    const [report] = await syncTrackers({ db, config: config(), fetch: fake.fetch, env: {} });
    expect(fake.calls[0]!.url.searchParams.get("since")).toBe("2026-12-05T10:00:00.000Z");
    expect(report).toMatchObject({ synced: 2, cursor: "2026-12-06T09:00:00.000Z" });

    const [twelve] = (await issueRepository(db).list()).filter((r) => r.issue.externalId === "12");
    expect(twelve?.issue).toMatchObject({ statusCategory: "done", rawStatus: "closed:completed" });
  });

  it("rapporte l'erreur d'une source sans faire avancer son curseur", async () => {
    fake.failNextWith(401);
    const [report] = await syncTrackers({ db, config: config(), fetch: fake.fetch, env: {} });
    expect(report?.error).toMatch(/401/);
    expect(report?.synced).toBe(0);
    expect(await syncStateRepository(db).get("tracker:github:acme/shop")).toBeNull();
  });

  it("ne lit pas les projets archivés", async () => {
    const reports = await syncTrackers({
      db,
      config: config({ projects: [{ slug: "shop", label: "Boutique", repo: "acme/shop", archived: true }] }),
      fetch: fake.fetch,
      env: {},
    });
    expect(reports).toEqual([]);
  });
});

describe("route de synchronisation (cron)", () => {
  const call = (handler: (r: Request) => Promise<Response>, token?: string) =>
    handler(new Request("http://localhost/api/cron/trackers", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

  it("refuse sans secret configuré, ou avec un mauvais jeton", async () => {
    const closed = createTrackerSyncHandler({ db, config: config(), fetch: fake.fetch, env: {} });
    expect((await call(closed, "x")).status).toBe(401);
    const handler = createTrackerSyncHandler({ db, config: config(), fetch: fake.fetch, env: { CRON_SECRET: "cron" } });
    expect((await call(handler, "faux")).status).toBe(401);
    expect((await call(handler)).status).toBe(401);
  });

  it("synchronise avec le bon jeton (200) et signale une source en erreur (502)", async () => {
    const handler = createTrackerSyncHandler({ db, config: config(), fetch: fake.fetch, env: { CRON_SECRET: "cron" } });
    const ok = await call(handler, "cron");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, sources: [{ synced: 4 }] });

    fake.failNextWith(500);
    const failed = await call(handler, "cron");
    expect(failed.status).toBe(502);
    expect(await failed.json()).toMatchObject({ ok: false });
  });
});
