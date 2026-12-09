import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "../../test/render";
import type { QualityPoint, QualityView } from "../../lib/quality";
import QualityClient from "./QualityClient";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ replace: vi.fn() })),
  useSearchParams: vi.fn(() => new URLSearchParams("")),
  usePathname: vi.fn(() => "/quality"),
}));

const point = (overrides: Partial<QualityPoint>): QualityPoint => ({
  measuredAt: "2026-12-09T10:00:00.000Z",
  branch: "main",
  commitSha: "abcdef1234",
  errors: null,
  warnings: null,
  coveragePct: null,
  vulnCritical: null,
  vulnHigh: null,
  vulnModerate: null,
  vulnLow: null,
  details: null,
  deltaErrors: null,
  deltaWarnings: null,
  deltaCoveragePct: null,
  deltaVulnHigh: null,
  ...overrides,
});

const view: QualityView = {
  project: { slug: "demo-ecommerce", label: "Demo Store QA Hub" },
  reports: {
    coverage: [
      point({ coveragePct: 62.5, deltaCoveragePct: 2.5, details: { lines: 62.5, branches: 40 } }),
      point({ measuredAt: "2026-12-08T10:00:00.000Z", coveragePct: 60 }),
    ],
    lint: [point({ errors: 2, warnings: 5, deltaErrors: -1, details: { topRules: { "no-unused-vars": 4, eqeqeq: 1 } } })],
    typecheck: [],
    audit: [point({ vulnCritical: 0, vulnHigh: 0, vulnModerate: 0, vulnLow: 3 })],
  },
};

describe("QualityClient", () => {
  it("affiche chaque mesure avec son verdict, son écart et ses détails", () => {
    render(<QualityClient views={[view]} />);
    expect(screen.getByText("Demo Store QA Hub", { selector: "h2" })).toBeInTheDocument();

    const coverage = within(screen.getByTestId("quality-coverage"));
    expect(coverage.getByText("62.5")).toBeInTheDocument();
    expect(coverage.getByText("À surveiller")).toBeInTheDocument(); // entre 50 et 75
    expect(coverage.getByText("+2.5")).toBeInTheDocument();
    expect(coverage.getByText("branches")).toBeInTheDocument();

    const lint = within(screen.getByTestId("quality-lint"));
    expect(lint.getByText("À corriger")).toBeInTheDocument();
    expect(lint.getByText("no-unused-vars")).toBeInTheDocument();
    expect(lint.getByText("5 avertissement(s)")).toBeInTheDocument();

    expect(within(screen.getByTestId("quality-typecheck")).getByText("Aucune mesure")).toBeInTheDocument();
    expect(within(screen.getByTestId("quality-audit")).getByText("OK")).toBeInTheDocument();
  });

  it("explique l'absence de mesure", () => {
    const empty: QualityView = { ...view, reports: { coverage: [], lint: [], typecheck: [], audit: [] } };
    render(<QualityClient views={[empty]} />);
    expect(screen.getByText("Aucune mesure de qualité")).toBeInTheDocument();
  });
});
