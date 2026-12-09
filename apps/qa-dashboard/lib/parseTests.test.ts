import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  parseSpecFile,
  parseMarkdownSpec,
  parseGherkinSpec,
  getProjectTestPlan,
  consolidateTestSuites,
} from "./parseTests";
import fs from "fs";
import { TestSuite } from "./utils";

vi.mock("fs", () => ({
  default: {
    readFileSync: vi.fn(),
    existsSync: vi.fn(),
    lstatSync: vi.fn(),
    readdirSync: vi.fn(),
  },
}));

describe("parseTests", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("parseSpecFile", () => {
    it("should parse a simple spec file correctly", () => {
      const mockContent = `
        test.describe('My Suite', () => {
          test('My Test', async ({ page }) => {
            await test.step('Step 1', async () => {});
          });
        });
      `;
      vi.mocked(fs.readFileSync).mockReturnValue(mockContent);

      const result = parseSpecFile("path/to/spec.ts", "spec.ts");

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("My Suite");
      expect(result[0].testCases).toHaveLength(1);
      expect(result[0].testCases[0].title).toBe("My Test");
      expect(result[0].testCases[0].steps).toHaveLength(1);
      expect(result[0].testCases[0].steps[0].title).toBe("Step 1");
    });
  });

  describe("parseMarkdownSpec", () => {
    it("should parse a markdown spec file correctly", () => {
      const mockContent = `
# Suite Title

## Application Overview
Some overview

## Test Scenarios

### Feature A
#### Scenario 1
**Steps:**
  1. Step 1
    - expect: result 1
  2. Step 2
      `;
      vi.mocked(fs.readFileSync).mockReturnValue(mockContent);

      const result = parseMarkdownSpec("path/to/spec.md", "spec.md");

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Feature A");
      expect(result[0].testCases[0].title).toBe("Scenario 1");
    });
  });

  describe("parseGherkinSpec", () => {
    it("should parse a gherkin spec file correctly", () => {
      const mockContent = `
Fonctionnalité: Authentification
  Description de la feature

  Scénario: Connexion réussie
    Etant donné que je suis sur la page de connexion
    Quand je saisis mes identifiants
    Alors je suis redirigé
      `;
      vi.mocked(fs.readFileSync).mockReturnValue(mockContent);

      const result = parseGherkinSpec("path/to/spec.feature", "spec.feature");

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Authentification");
      expect(result[0].testCases).toHaveLength(1);
      expect(result[0].testCases[0].title).toBe("Connexion réussie");
      expect(result[0].testCases[0].steps).toHaveLength(3);
    });

    it("should parse gherkin spec with Contexte and accented keywords", () => {
      const mockContent = `
@shop @visual
Fonctionnalité: Actualisation
  Contexte:
    Étant donné que je suis sur la page d'accueil
    Et que les flags sont activés

  Scénario: Actualiser situation
    Quand je clique sur Actualiser
    Donc je suis redirigé
    Alors le résultat correspond au snapshot
      `;
      vi.mocked(fs.readFileSync).mockReturnValue(mockContent);

      const result = parseGherkinSpec("path/to/actualisation.feature", "shop/visual/actualisation.feature");

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe("Actualisation");
      expect(result[0].testCases).toHaveLength(1);
      expect(result[0].testCases[0].title).toBe("Actualiser situation");
      expect(result[0].testCases[0].steps).toHaveLength(5);
      expect(result[0].testCases[0].steps[0].title).toBe("Étant donné que je suis sur la page d'accueil");
      expect(result[0].testCases[0].steps[1].title).toBe("Et que les flags sont activés");
      expect(result[0].testCases[0].steps[2].title).toBe("Quand je clique sur Actualiser");
      expect(result[0].testCases[0].steps[3].title).toBe("Donc je suis redirigé");
      expect(result[0].testCases[0].steps[4].title).toBe("Alors le résultat correspond au snapshot");
    });
  });

  describe("getProjectTestPlan", () => {
    it("should scan specs directory and match with implementation (.feature)", () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readdirSync).mockImplementation(((p: fs.PathLike) => {
        const pathStr = p.toString();
        if (pathStr.endsWith("specs")) return ["shop"];
        if (pathStr.endsWith("shop") && pathStr.includes("specs")) return ["auth.feature"];
        if (pathStr.endsWith("tests")) return ["shop"];
        if (pathStr.endsWith("shop") && pathStr.includes("tests")) return ["auth.spec.ts"];
        return [];
      }) as unknown as typeof fs.readdirSync);

      vi.mocked(fs.lstatSync).mockImplementation((p) => {
        const pathStr = p.toString();
        return {
          isDirectory: () => !pathStr.endsWith(".feature") && !pathStr.endsWith(".ts"),
        } as unknown as fs.Stats;
      });

      vi.mocked(fs.readFileSync).mockImplementation((p) => {
        const pathStr = p.toString();
        if (pathStr.endsWith(".feature")) {
          return `Fonctionnalité: Auth\nScénario: Login\nQuand je saisis...`;
        }
        if (pathStr.endsWith(".ts")) {
          return `test.describe('Auth', () => { test('Login', () => {}) })`;
        }
        return "";
      });

      const allTests = getProjectTestPlan(["shop"]);

      expect(allTests).toHaveLength(1);
      expect(allTests[0].title).toBe("Auth");
      expect(allTests[0].testCases[0].automated).toBe(true);
    });
  });

  describe("consolidateTestSuites", () => {
    it("should group components and visual suites with the default rules", () => {
      const rawSuites: TestSuite[] = [
        {
          id: "suite-date-picker",
          title: "Composant DatePicker",
          file: "shop/components/date-picker.feature",
          automatedCount: 2,
          testCases: [
            { id: "tc-dp-1", title: "DatePicker Situation", steps: [], file: "shop/components/date-picker.feature" },
            { id: "tc-dp-2", title: "DatePicker Donation", steps: [], file: "shop/components/date-picker.feature" },
          ],
        },
        {
          id: "suite-delete-modal",
          title: "Composant DeleteModal",
          file: "shop/components/delete-modal.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-dm-1", title: "DeleteModal Budget", steps: [], file: "shop/components/delete-modal.feature" },
          ],
        },
        {
          id: "suite-visual-actu",
          title: "Régression visuelle actualisation",
          file: "shop/visual/actualisation.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-vis-1", title: "Visuel Actualisation", steps: [], file: "shop/visual/actualisation.feature" },
          ],
        },
        {
          id: "suite-account-profile",
          title: "Compte - Profil",
          file: "shop/account/profile-limits.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-bv-1", title: "Limite du profil", steps: [], file: "shop/account/profile-limits.feature" },
          ],
        },
        {
          id: "suite-auth",
          title: "Authentification",
          file: "shop/auth.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-auth-1", title: "Login", steps: [], file: "shop/auth.feature" },
          ],
        },
      ];

      const consolidated = consolidateTestSuites(rawSuites);

      expect(consolidated).toHaveLength(4);

      const compSuite = consolidated.find((s) => s.title === "Composants");
      expect(compSuite).toBeDefined();
      expect(compSuite?.testCases).toHaveLength(3);
      expect(compSuite?.automatedCount).toBe(3);

      const visSuite = consolidated.find((s) => s.title === "Tests Visuels");
      expect(visSuite).toBeDefined();
      expect(visSuite?.testCases).toHaveLength(1);

      // Sans règle dédiée, une suite garde son titre d'origine.
      const bvSuite = consolidated.find((s) => s.title === "Compte - Profil");
      expect(bvSuite).toBeDefined();
      expect(bvSuite?.testCases).toHaveLength(1);

      const authSuite = consolidated.find((s) => s.title === "Authentification");
      expect(authSuite).toBeDefined();
      expect(authSuite?.testCases).toHaveLength(1);
    });

    it("should keep one group per project folder", () => {
      const consolidated = consolidateTestSuites([
        {
          id: "a",
          title: "Bouton",
          file: "shop/components/button.feature",
          testCases: [{ id: "a1", title: "A", steps: [], file: "shop/components/button.feature" }],
        },
        {
          id: "b",
          title: "Bouton",
          file: "crm/components/button.feature",
          testCases: [{ id: "b1", title: "B", steps: [], file: "crm/components/button.feature" }],
        },
      ]);

      expect(consolidated.map((s) => s.file).sort()).toEqual([
        "crm/components",
        "shop/components",
      ]);
      expect(consolidated.every((s) => s.title === "Composants")).toBe(true);
    });

    it("should group suites with custom feature rules", () => {
      const crmSuites: TestSuite[] = [
        {
          id: "suite-gl-details",
          title: "Commande - Détail produit",
          file: "crm/checkout/product-details.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-gl-1", title: "Détail produit", steps: [], file: "crm/checkout/product-details.feature" },
          ],
        },
        {
          id: "suite-gl-summary",
          title: "Commande - Récapitulatif",
          file: "crm/checkout/summary.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-gl-2", title: "Récapitulatif commande", steps: [], file: "crm/checkout/summary.feature" },
          ],
        },
        {
          id: "suite-crm-auth",
          title: "Authentification",
          file: "crm/auth.feature",
          automatedCount: 1,
          testCases: [
            { id: "tc-crm-auth-1", title: "Login CRM", steps: [], file: "crm/auth.feature" },
          ],
        },
      ];

      const consolidated = consolidateTestSuites(crmSuites, [
        { id: "checkout", title: "Tunnel de commande", pathSegments: ["checkout"] },
      ]);

      expect(consolidated).toHaveLength(2);

      const glSubSuite = consolidated.find((s) => s.title === "Tunnel de commande");
      expect(glSubSuite).toBeDefined();
      expect(glSubSuite?.testCases).toHaveLength(2);
      expect(glSubSuite?.automatedCount).toBe(2);

      const authSuite = consolidated.find((s) => s.title === "Authentification");
      expect(authSuite).toBeDefined();
    });
  });
});
