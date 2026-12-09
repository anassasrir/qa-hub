import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { QaHubDb } from "../client";
import { createTestDb } from "../test-db";
import { projectRepository } from "./projects";

let db: QaHubDb;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
});

afterEach(() => close());

describe("projectRepository.syncFromConfig", () => {
  it("crée les projets de la config", async () => {
    const repo = projectRepository(db);
    await repo.syncFromConfig([
      { slug: "shop", label: "Boutique", repo: "acme/shop", archived: false },
      { slug: "blog", label: "Blog", archived: true },
    ]);
    const rows = await repo.list();
    expect(rows.map((p) => [p.slug, p.repo, p.archivedAt !== null])).toEqual([
      ["blog", null, true],
      ["shop", "acme/shop", false],
    ]);
  });

  it("met à jour les libellés, archive les projets retirés et réactive ceux qui reviennent", async () => {
    const repo = projectRepository(db);
    await repo.syncFromConfig([
      { slug: "shop", label: "Boutique", archived: false },
      { slug: "blog", label: "Blog", archived: false },
    ]);

    await repo.syncFromConfig([{ slug: "shop", label: "Boutique en ligne", archived: false }]);
    let rows = await repo.list();
    expect(rows.find((p) => p.slug === "shop")).toMatchObject({ label: "Boutique en ligne", archivedAt: null });
    expect(rows.find((p) => p.slug === "blog")?.archivedAt).toBeInstanceOf(Date);

    await repo.syncFromConfig([
      { slug: "shop", label: "Boutique en ligne", archived: false },
      { slug: "blog", label: "Blog", archived: false },
    ]);
    rows = await repo.list();
    expect(rows.every((p) => p.archivedAt === null)).toBe(true);
  });

  it("garde la date d'archivage d'origine quand la config la confirme", async () => {
    const repo = projectRepository(db);
    await repo.syncFromConfig([{ slug: "blog", label: "Blog", archived: true }]);
    const [first] = await repo.list();
    await repo.syncFromConfig([{ slug: "blog", label: "Blog", archived: true }]);
    const [second] = await repo.list();
    expect(second?.archivedAt?.getTime()).toBe(first?.archivedAt?.getTime());
  });

  it("archive tout quand la config est vide", async () => {
    const repo = projectRepository(db);
    await repo.syncFromConfig([{ slug: "shop", label: "Boutique", archived: false }]);
    await repo.syncFromConfig([]);
    const [shop] = await repo.list();
    expect(shop?.archivedAt).toBeInstanceOf(Date);
  });
});
