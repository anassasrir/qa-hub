import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { QaHubDb } from "../client";
import { createTestDb } from "../test-db";
import { projectRepository } from "./projects";
import { qualityRepository } from "./quality";

let db: QaHubDb;
let close: () => Promise<void>;
let quality: ReturnType<typeof qualityRepository>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  quality = qualityRepository(db);
  await projectRepository(db).syncFromConfig([{ slug: "shop", label: "Boutique", archived: false }]);
});

afterEach(() => close());

const day = (d: number) => new Date(Date.UTC(2026, 11, d));

describe("qualityRepository", () => {
  it("calcule l'écart avec la mesure précédente, du plus récent au plus ancien", async () => {
    await quality.record({ projectSlug: "shop", reportType: "coverage", measuredAt: day(1), coveragePct: 70.5 });
    await quality.record({ projectSlug: "shop", reportType: "coverage", measuredAt: day(2), coveragePct: 72.25 });
    await quality.record({ projectSlug: "shop", reportType: "coverage", measuredAt: day(3), coveragePct: 71 });
    // Une autre série ne doit pas interférer.
    await quality.record({ projectSlug: "shop", reportType: "lint", measuredAt: day(2), errors: 4, warnings: 10 });

    const trend = await quality.trend("shop", "coverage");
    expect(trend.map((p) => [p.coveragePct, p.deltaCoveragePct])).toEqual([
      [71, -1.25],
      [72.25, 1.75],
      [70.5, null],
    ]);
  });

  it("calcule l'écart même quand la fenêtre affichée est plus courte que l'historique", async () => {
    for (const [d, errors] of [[1, 10], [2, 7], [3, 9]] as const) {
      await quality.record({ projectSlug: "shop", reportType: "lint", measuredAt: day(d), errors, warnings: 0 });
    }
    const trend = await quality.trend("shop", "lint", 2);
    expect(trend.map((p) => [p.errors, p.deltaErrors])).toEqual([
      [9, 2],
      [7, -3],
    ]);
  });

  it("remplace une mesure rejouée au même instant", async () => {
    await quality.record({ projectSlug: "shop", reportType: "audit", measuredAt: day(1), vulnHigh: 3 });
    await quality.record({
      projectSlug: "shop",
      reportType: "audit",
      measuredAt: day(1),
      vulnHigh: 1,
      details: { advisories: ["GHSA-x"] },
    });
    const trend = await quality.trend("shop", "audit");
    expect(trend).toHaveLength(1);
    expect(trend[0]).toMatchObject({ vulnHigh: 1, details: { advisories: ["GHSA-x"] } });
  });

  it("refuse une couverture hors de 0–100", async () => {
    await expect(
      quality.record({ projectSlug: "shop", reportType: "coverage", measuredAt: day(1), coveragePct: 120 }),
    ).rejects.toThrow();
  });
});
