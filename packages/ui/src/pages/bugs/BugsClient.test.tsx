import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "../../test/render";
import type { BugIssue, BugsView } from "../../lib/bugs";
import BugsClient, { formatMttr } from "./BugsClient";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ replace: vi.fn() })),
  useSearchParams: vi.fn(() => new URLSearchParams("")),
  usePathname: vi.fn(() => "/bugs"),
}));

const issue = (overrides: Partial<BugIssue>): BugIssue => ({
  id: 1,
  externalId: "12",
  title: "Le panier se vide",
  url: "https://github.com/acme/demo/issues/12",
  statusCategory: "todo",
  rawStatus: "open",
  priority: "P1",
  isBug: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  resolvedAt: null,
  tests: [{ file: "e2e/panier.spec.ts", title: "Panier › ajoute un article" }],
  ...overrides,
});

const view: BugsView = {
  project: { slug: "demo-ecommerce", label: "Demo Store QA Hub" },
  trackerType: "github",
  canRead: true,
  metrics: { open: 1, resolved: 2, mttrHours: 30, windowDays: 90 },
  issues: [
    issue({}),
    issue({ id: 2, externalId: "9", title: "Ancien bug", statusCategory: "done", resolvedAt: "2026-12-02T00:00:00.000Z", tests: [] }),
  ],
};

describe("BugsClient", () => {
  it("affiche les indicateurs, les tickets ouverts et leurs tests liés", () => {
    render(<BugsClient views={[view]} />);
    expect(screen.getByText("Bugs ouverts")).toBeInTheDocument();
    expect(screen.getByText("30 h")).toBeInTheDocument();
    expect(screen.getByText("Le panier se vide").closest("a")).toHaveAttribute("href", view.issues[0]!.url);
    expect(screen.getByText("Panier › ajoute un article")).toBeInTheDocument();
    expect(screen.queryByText("Ancien bug")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Afficher les tickets résolus"));
    expect(screen.getByText("Ancien bug")).toBeInTheDocument();
  });

  it("signale un tracker en mode liens, sans indicateurs", () => {
    render(<BugsClient views={[{ ...view, trackerType: "jira", canRead: false, metrics: null }]} />);
    expect(screen.queryByText("Bugs ouverts")).not.toBeInTheDocument();
    expect(screen.getByText(/Le tracker jira n'est pas lu par qa-hub/)).toBeInTheDocument();
  });

  it("explique l'absence de ticket", () => {
    render(<BugsClient views={[{ ...view, metrics: null, issues: [] }]} />);
    expect(screen.getByText("Aucun ticket")).toBeInTheDocument();
  });

  it("formate le MTTR en heures puis en jours", () => {
    expect([formatMttr(null), formatMttr(5.4), formatMttr(72)]).toEqual(["—", "5 h", "3.0 j"]);
  });
});
