import { describe, it, expect, vi } from "vitest";
import { render, screen } from "../test/render";
import { FeatureHealthChart, FailureTypeChart } from "./AdvancedKPIs";
import React from "react";

// jsdom n'a pas de mise en page : on donne une taille fixe pour que Recharts dessine les axes.
vi.mock("recharts", async (importOriginal) => {
  const recharts = await importOriginal<typeof import("recharts")>();
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
      <recharts.ResponsiveContainer width={800} height={400}>
        {children}
      </recharts.ResponsiveContainer>
    ),
  };
});

const mockTests = [
  {
    file: "tests/auth.spec.ts",
    status: "passed",
    title: "test 1",
    suite: "suite 1",
    duration: 100,
    project: "project",
    results: [],
  },
  {
    file: "tests/auth.spec.ts",
    status: "failed",
    title: "test 2",
    suite: "suite 1",
    duration: 100,
    project: "project",
    results: [
      {
        status: "failed",
        duration: 100,
        error: { message: "timeout", stack: "" },
        attachments: [],
      },
    ],
  },
  {
    file: "tests/payment.spec.ts",
    status: "passed",
    title: "test 3",
    suite: "suite 2",
    duration: 100,
    project: "project",
    results: [],
  },
];

describe("AdvancedKPIs", () => {
  describe("FeatureHealthChart", () => {
    it("should render the chart title", () => {
      render(<FeatureHealthChart tests={mockTests} />);
      expect(screen.getByText(/Santé des Modules/i)).toBeInTheDocument();
      expect(screen.getByText(/% de succès par fichier/i)).toBeInTheDocument();
    });

    it("should render the module names", () => {
      render(<FeatureHealthChart tests={mockTests} />);
      // The component removes .spec.ts
      expect(screen.getAllByText("auth").length).toBeGreaterThan(0);
      expect(screen.getAllByText("payment").length).toBeGreaterThan(0);
    });

    it("retire toutes les extensions de test (.spec.tsx, .test.ts)", () => {
      const tests = [
        { ...mockTests[0], file: "components/bouton.spec.tsx" },
        { ...mockTests[0], file: "src/prix.test.ts" },
      ];
      render(<FeatureHealthChart tests={tests} />);
      expect(screen.getAllByText("bouton").length).toBeGreaterThan(0);
      expect(screen.getAllByText("prix").length).toBeGreaterThan(0);
      expect(screen.queryByText("boutonx")).not.toBeInTheDocument();
    });
  });

  describe("FailureTypeChart", () => {
    it("should render the chart title", () => {
      render(<FailureTypeChart tests={mockTests} />);
      expect(screen.getByText("Motifs d'Échec")).toBeInTheDocument();
    });

    it('should show "Aucun échec détecté" when no failures', () => {
      render(<FailureTypeChart tests={[mockTests[0], mockTests[2]]} />);
      expect(screen.getByText("Aucun échec détecté")).toBeInTheDocument();
    });

    it("should group failures by type", () => {
      const failedTests = [
        {
          file: "tests/1.spec.ts",
          status: "failed",
          title: "t1",
          suite: "s",
          duration: 1,
          project: "p",
          results: [
            {
              status: "failed",
              duration: 1,
              error: { message: "timeout occurred", stack: "" },
              attachments: [],
            },
          ],
        },
        {
          file: "tests/2.spec.ts",
          status: "failed",
          title: "t2",
          suite: "s",
          duration: 1,
          project: "p",
          results: [
            {
              status: "failed",
              duration: 1,
              error: { message: "expect(received).toBe(expected)", stack: "" },
              attachments: [],
            },
          ],
        },
        {
          file: "tests/3.spec.ts",
          status: "failed",
          title: "t3",
          suite: "s",
          duration: 1,
          project: "p",
          results: [
            {
              status: "failed",
              duration: 1,
              error: { message: "other error", stack: "" },
              attachments: [],
            },
          ],
        },
      ];
      render(<FailureTypeChart tests={failedTests} />);
      expect(screen.getAllByText("Timeouts")[0]).toBeInTheDocument();
      expect(screen.getAllByText("Assertions")[0]).toBeInTheDocument();
      expect(screen.getAllByText("Autres")[0]).toBeInTheDocument();
    });
  });
});
