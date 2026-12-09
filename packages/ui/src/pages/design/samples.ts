import type { RunData, TestData } from "../../lib/utils";

/** Données d'exemple de la page /design : fixes, pour que chaque composant montre tous ses états. */

const DEFINITIONS: { title: string; file: string; category: TestData["category"]; project: string }[] = [
  { title: "Panier › ajoute un article", file: "e2e/panier.spec.ts", category: "functional", project: "chromium" },
  { title: "Panier › applique un code promo", file: "e2e/panier.spec.ts", category: "functional", project: "chromium" },
  { title: "Paiement › carte acceptée", file: "e2e/paiement.spec.ts", category: "functional", project: "firefox" },
  { title: "Paiement › 3-D Secure", file: "e2e/paiement.spec.ts", category: "functional", project: "webkit" },
  { title: "Paiement › virement", file: "e2e/paiement.spec.ts", category: "functional", project: "chromium" },
  { title: "Compte › connexion", file: "e2e/compte.spec.ts", category: "functional", project: "Mobile Safari iPhone" },
  { title: "Compte › mot de passe oublié", file: "e2e/compte.spec.ts", category: "functional", project: "Pixel Android" },
  { title: "Bouton › état désactivé", file: "components/bouton.spec.tsx", category: "component", project: "chromium" },
  { title: "Carte produit › prix barré", file: "components/carte.spec.tsx", category: "component", project: "firefox" },
  { title: "Accueil › capture pleine page", file: "visual/accueil.spec.ts", category: "visual", project: "chromium" },
  { title: "Recherche › suggestions", file: "e2e/recherche.spec.ts", category: "functional", project: "webkit" },
  { title: "Recherche › aucun résultat", file: "e2e/recherche.spec.ts", category: "functional", project: "chromium" },
];

/** Statut de chaque test, run par run (index 0 : le plus récent). */
const STATUSES = ["passed", "unexpected", "passed", "flaky", "skipped", "passed", "flaky", "passed", "passed", "unexpected", "passed", "passed"];

function test(index: number, runIndex: number): TestData {
  const def = DEFINITIONS[index];
  // Les runs plus anciens sont un peu plus verts : la tendance progresse puis rechute.
  const status = runIndex > 3 && STATUSES[index] === "unexpected" ? "passed" : STATUSES[index];
  const failed = status === "unexpected";
  const duration = 800 + ((index * 937 + runIndex * 211) % 4200);
  return {
    title: def.title,
    suite: def.title.split(" › ")[0],
    status,
    duration,
    file: def.file,
    project: def.project,
    category: def.category,
    tags: index === 1 ? ["@bug:101"] : [],
    results: [
      {
        status: failed ? "failed" : status === "flaky" ? "failed" : status === "skipped" ? "skipped" : "passed",
        duration,
        error: failed || status === "flaky"
          ? { message: index === 9 ? "Test timeout of 30000ms exceeded." : 'expect(received).toBe(expected)\n\nExpected: "45,00 €"', stack: `    at ${def.file}:42:7` }
          : null,
        attachments: [],
      },
      ...(status === "flaky" ? [{ status: "passed", duration, error: null, attachments: [] }] : []),
    ],
  };
}

function run(runIndex: number): RunData {
  const tests = DEFINITIONS.map((_, i) => test(i, runIndex));
  const count = (s: string) => tests.filter((t) => t.status === s).length;
  const day = new Date(Date.UTC(2026, 11, 9 - runIndex, 6));
  return {
    id: `CI Run - ${120 - runIndex}`,
    date: day.toISOString(),
    project: "demo",
    branch: "main",
    environment: "staging",
    stats: {
      total: tests.length,
      expected: count("passed"),
      unexpected: count("unexpected"),
      skipped: count("skipped"),
      flaky: count("flaky"),
      duration: tests.reduce((sum, t) => sum + t.duration, 0),
    },
    tests,
  };
}

/** Huit runs, du plus récent au plus ancien. */
export const SAMPLE_HISTORY: RunData[] = Array.from({ length: 8 }, (_, i) => run(i));
export const SAMPLE_RUN = SAMPLE_HISTORY[0];
