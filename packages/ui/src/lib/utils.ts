export interface TestStep {
  title: string;
  duration: number;
  error?: {
    message: string;
    stack: string;
  };
  steps?: TestStep[];
}

export interface TestResult {
  status: string;
  duration: number;
  error: {
    message: string;
    stack: string;
  } | null;
  attachments: {
    name: string;
    contentType: string;
    path: string;
  }[];
  steps?: TestStep[];
}

export type TestCategory = "functional" | "component" | "visual";

export interface TestData {
  title: string;
  suite: string;
  status: string;
  duration: number;
  file: string;
  project: string;
  results: TestResult[];
  reportUrl?: string;
  category?: TestCategory;
  tags?: string[];
}

export interface RunStats {
  total: number;
  expected: number;
  unexpected: number;
  skipped: number;
  flaky: number;
  duration: number;
}

export interface CategoryBreakdown {
  functional: RunStats;
  component: RunStats;
  visual: RunStats;
}

/**
 * Infère la catégorie d'un test ('functional' | 'component' | 'visual')
 * à partir du chemin de fichier et/ou des tags du titre.
 */
/**
 * Projet de rattachement : un projet Playwright dédié aux tests visuels
 * (suffixe `-visual`) est rattaché à son projet de base.
 */
export function baseProject(project?: string): string {
  return (project || "").replace(/-visual$/, "");
}

export function inferTestCategory(
  file?: string,
  titleOrTags?: string | string[],
): TestCategory {
  const f = (file || "").toLowerCase();
  const rawTags = Array.isArray(titleOrTags)
    ? titleOrTags
    : (titleOrTags || "").match(/@[\w-]+/g) || [];
  const tags = rawTags.map((t) => t.toLowerCase());

  if (
    f.includes("/visual/") ||
    f.includes("visual-tests") ||
    f.includes(".visual.") ||
    tags.includes("@visual") ||
    tags.includes("visual")
  ) {
    return "visual";
  }

  if (
    f.includes("/components/") ||
    tags.includes("@components") ||
    tags.includes("@component") ||
    tags.includes("components") ||
    tags.includes("component")
  ) {
    return "component";
  }

  return "functional";
}

/**
 * Calcule la ventilation des statistiques par catégorie (fonctionnel, composant, visuel).
 */
export function computeCategoryBreakdown(tests: TestData[]): CategoryBreakdown {
  const init = (): RunStats => ({
    total: 0,
    expected: 0,
    unexpected: 0,
    skipped: 0,
    flaky: 0,
    duration: 0,
  });

  const breakdown: CategoryBreakdown = {
    functional: init(),
    component: init(),
    visual: init(),
  };

  for (const t of tests) {
    const cat = t.category || inferTestCategory(t.file, t.title);
    const target = breakdown[cat] || breakdown.functional;
    target.total++;
    target.duration += t.duration || 0;
    const status = t.status?.toLowerCase();
    if (status === "passed" || status === "expected") target.expected++;
    else if (status === "failed" || status === "unexpected") target.unexpected++;
    else if (status === "flaky") target.flaky++;
    else if (status === "skipped") target.skipped++;
    else target.expected++;
  }

  return breakdown;
}

export interface RunData {
  id: string;
  date: string;
  project?: string;
  branch?: string;
  environment?: string;
  commitSha?: string;
  /** Lien vers le pipeline de CI. */
  runUrl?: string;
  stats: RunStats;
  tests: TestData[];
}

export interface PlaywrightSuite {
  title: string;
  suites?: PlaywrightSuite[];
  specs?: {
    title: string;
    file: string;
    tags?: string[];
    tests: {
      projectName: string;
      status: string;
      results: {
        status: string;
        duration: number;
        error?: {
          message: string;
          stack: string;
        };
        attachments?: {
          name: string;
          contentType: string;
          path: string;
        }[];
        steps?: TestStep[];
      }[];
    }[];
  }[];
}

export interface PlaywrightJson {
  suites: PlaywrightSuite[];
  config: {
    projects: { name: string }[];
  };
  stats?: {
    expected: number;
    unexpected: number;
    skipped: number;
    flaky: number;
    duration: number;
    expected_duration?: number;
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) {
    return `${minutes}min ${remainingSeconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}min ${remainingSeconds}s`;
}

/**
 * Couleurs du thème pour les styles en ligne et les graphiques : des variables CSS, posées par la
 * mise en page (ou par un conteneur, comme sur la page /design).
 */
export const THEME = {
  colors: {
    passed: "var(--qa-passed)",
    failed: "var(--qa-failed)",
    flaky: "var(--qa-flaky)",
    skipped: "var(--qa-skipped)",
    empty: "var(--qa-empty)",
    blue: "var(--qa-primary)",
    slate: {
      50: "var(--color-slate-50)",
      100: "var(--color-slate-100)",
      200: "var(--color-slate-200)",
      300: "var(--color-slate-300)",
      400: "var(--color-slate-400)",
      500: "var(--color-slate-500)",
      600: "var(--color-slate-600)",
      900: "var(--color-slate-900)",
    },
  },
  radius: {
    "3xl": "24px",
    "4xl": "32px",
    "full": "9999px"
  }
};

/**
 * Couleur à une opacité donnée, `opacity` sur 255 comme l'ancien suffixe hexadécimal (`0x15`).
 * Passe par `color-mix()` : la couleur peut être une variable CSS.
 */
export function alpha(color: string, opacity: number): string {
  return `color-mix(in srgb, ${color} ${Math.round((opacity / 255) * 100)}%, transparent)`;
}

export const TMS_PROJECT_STORAGE_KEY = "tms_project";

/**
 * Récupère le projet sauvegardé dans le localStorage.
 * Retourne null si aucun projet spécifique n'est sauvegardé ou s'il s'agit de "all".
 */
export function getStoredProject(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = localStorage.getItem(TMS_PROJECT_STORAGE_KEY);
    return val && val !== "all" ? val : null;
  } catch {
    return null;
  }
}

/**
 * Enregistre ou supprime le projet sélectionné dans le localStorage.
 * Si le projet est null, indéfini ou "all", l'entrée est supprimée du localStorage.
 */
export function setStoredProject(projectId: string | null | undefined): void {
  if (typeof window === "undefined") return;
  try {
    if (!projectId || projectId === "all") {
      localStorage.removeItem(TMS_PROJECT_STORAGE_KEY);
    } else {
      localStorage.setItem(TMS_PROJECT_STORAGE_KEY, projectId);
    }
  } catch {
    // Ignore les erreurs d'accès au localStorage (ex: navigation privée, quota)
  }
}

export interface ComparisonItem {
  suite: string;
  title: string;
  file: string;
  statusA?: string;
  statusB?: string;
  status?: string;
}

export interface ComparisonResult {
  regressions: ComparisonItem[];
  improvements: ComparisonItem[];
  added: ComparisonItem[];
  removed: ComparisonItem[];
}

/**
 * Compare deux runs de tests pour déterminer les régressions, améliorations, ajouts et retraits de tests.
 * runA correspond au run de référence (ex: run N-1) et runB au run cible (ex: run N).
 */
export function computeRunComparison(
  runA: Pick<RunData, "tests"> | null | undefined,
  runB: Pick<RunData, "tests"> | null | undefined,
): ComparisonResult | null {
  if (!runA || !runB) return null;

  const mapA = new Map(runA.tests.map((t) => [`${t.suite} > ${t.title}`, t]));
  const mapB = new Map(runB.tests.map((t) => [`${t.suite} > ${t.title}`, t]));

  const regressions: ComparisonItem[] = [];
  const improvements: ComparisonItem[] = [];
  const added: ComparisonItem[] = [];
  const removed: ComparisonItem[] = [];

  const isPassed = (status: string) =>
    status === "passed" || status === "expected" || status === "flaky";

  runA.tests.forEach((testA) => {
    const key = `${testA.suite} > ${testA.title}`;
    const testB = mapB.get(key);

    if (!testB) {
      removed.push({
        suite: testA.suite,
        title: testA.title,
        file: testA.file,
        status: testA.status,
      });
    } else {
      const isPassedA = isPassed(testA.status);
      const isPassedB = isPassed(testB.status);

      if (isPassedA && !isPassedB) {
        regressions.push({
          suite: testA.suite,
          title: testA.title,
          file: testA.file,
          statusA: testA.status,
          statusB: testB.status,
        });
      } else if (!isPassedA && isPassedB) {
        improvements.push({
          suite: testA.suite,
          title: testA.title,
          file: testA.file,
          statusA: testA.status,
          statusB: testB.status,
        });
      }
    }
  });

  runB.tests.forEach((testB) => {
    const key = `${testB.suite} > ${testB.title}`;
    if (!mapA.has(key)) {
      added.push({
        suite: testB.suite,
        title: testB.title,
        file: testB.file,
        status: testB.status,
      });
    }
  });

  return { regressions, improvements, added, removed };
}

export interface TestCase {
  id: string;
  title: string;
  steps: { title: string }[];
  file: string;
  automated?: boolean;
  status?: "run" | "skip" | "fixme" | "only";
  tags?: string[];
}

export interface TestSuite {
  id: string;
  title: string;
  testCases: TestCase[];
  file: string;
  /** Projet (slug) auquel appartient la suite. */
  project?: string;
  automatedCount?: number;
}

/**
 * Règle de regroupement des suites en fonctionnalités.
 * Un fichier appartient au groupe si l'un de ses dossiers figure dans `pathSegments`.
 */
export interface FeatureGroupRule {
  id: string;
  title: string;
  pathSegments: string[];
}

/** Regroupements génériques, valables pour tout projet. */
export const DEFAULT_FEATURE_GROUPS: FeatureGroupRule[] = [
  { id: "components", title: "Composants", pathSegments: ["components"] },
  { id: "visual", title: "Tests Visuels", pathSegments: ["visual", "visual-tests"] },
];

function normalizePath(filePath?: string): string {
  return (filePath || "").replace(/\\/g, "/").toLowerCase();
}

interface FeatureGroupMatch {
  rule: FeatureGroupRule;
  /** Chemin jusqu'au dossier du groupe inclus (ex. `shop/components`). */
  prefix: string;
}

function findFeatureGroup(
  filePath: string | undefined,
  groups: FeatureGroupRule[],
): FeatureGroupMatch | undefined {
  const dirs = normalizePath(filePath).split("/").slice(0, -1);
  for (const rule of groups) {
    const index = dirs.findIndex((dir) => rule.pathSegments.includes(dir));
    if (index >= 0) {
      return { rule, prefix: dirs.slice(0, index + 1).join("/") };
    }
  }
  return undefined;
}

const IGNORED_SUITE_TITLES = new Set(["untitled", "n/a", "unknown"]);

/**
 * Détermine le nom de la fonctionnalité (Feature) d'un test, de façon cohérente
 * entre /testplan et /details.
 */
export function inferFeatureName(
  filePath?: string,
  suiteTitle?: string,
  groups: FeatureGroupRule[] = DEFAULT_FEATURE_GROUPS,
): string {
  // 1. Regroupements configurés (alignés sur consolidateTestSuites)
  const match = findFeatureGroup(filePath, groups);
  if (match) return match.rule.title;

  // 2. Titre de suite pertinent (issu de Feature: ou test.describe)
  const title = (suiteTitle || "").trim();
  if (
    title &&
    !title.includes(".spec.") &&
    !title.includes(".feature") &&
    !title.includes("/") &&
    !IGNORED_SUITE_TITLES.has(title.toLowerCase())
  ) {
    return title;
  }

  // 3. Nom de fichier sans extension, en Title Case
  const fileName = normalizePath(filePath).split("/").pop() || "";
  const cleanBaseName = fileName
    .replace(/\.feature\.spec\.(js|ts)$/i, "")
    .replace(/\.spec\.(js|ts)$/i, "")
    .replace(/\.feature$/i, "")
    .replace(/\.plan\.md$/i, "");

  if (cleanBaseName && cleanBaseName !== "unknown") {
    return cleanBaseName
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  return "Autre";
}

/**
 * Regroupe les suites selon les règles de fonctionnalité (par défaut : composants
 * et tests visuels), les autres suites restant telles quelles. Un groupe est créé
 * par dossier (ex. `shop/components`), pour ne pas mélanger les projets.
 */
export function consolidateTestSuites(
  suites: TestSuite[],
  groups: FeatureGroupRule[] = DEFAULT_FEATURE_GROUPS,
): TestSuite[] {
  const result: TestSuite[] = [];
  const merged = new Map<string, TestSuite>();

  for (const suite of suites) {
    const match = findFeatureGroup(suite.file, groups);
    if (!match) {
      result.push(suite);
      continue;
    }
    // Un groupe ne fusionne que les suites d'un même projet.
    const key = `${suite.project ?? ""}\u0000${match.prefix}`;
    const target = merged.get(key) ?? {
      id: suite.project ? `${suite.project}:${match.rule.id}:${match.prefix}` : `${match.rule.id}:${match.prefix}`,
      title: match.rule.title,
      file: match.prefix,
      testCases: [],
      automatedCount: 0,
      ...(suite.project ? { project: suite.project } : {}),
    };
    target.testCases.push(...suite.testCases);
    target.automatedCount = (target.automatedCount || 0) + (suite.automatedCount || 0);
    merged.set(key, target);
  }

  result.push(...merged.values());
  result.sort((a, b) =>
    a.title.localeCompare(b.title, "fr", { sensitivity: "base" }),
  );

  return result;
}

