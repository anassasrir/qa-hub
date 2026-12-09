import type { QualityReportPayload } from "./payload.js";

/** `coverage/coverage-summary.json` (Istanbul / Vitest `json-summary`). */
export interface CoverageSummary {
  total?: Record<string, { pct?: number | string }>;
}

/** Couverture des lignes (sinon des instructions), avec le détail des autres métriques. */
export function parseCoverage(summary: CoverageSummary): QualityReportPayload | null {
  const total = summary.total;
  const pct = Number(total?.lines?.pct ?? total?.statements?.pct);
  if (!total || !Number.isFinite(pct)) return null;
  const details = Object.fromEntries(
    Object.entries(total).flatMap(([k, v]) => (Number.isFinite(Number(v?.pct)) ? [[k, Number(v.pct)]] : [])),
  );
  return { reportType: "coverage", coveragePct: Math.min(100, Math.max(0, pct)), details };
}

/** ESLint `--format json` : liste de fichiers avec leurs compteurs. */
export function parseEslint(report: unknown): QualityReportPayload | null {
  if (!Array.isArray(report)) return null;
  let errors = 0;
  let warnings = 0;
  const rules = new Map<string, number>();
  for (const file of report as { errorCount?: number; warningCount?: number; messages?: { ruleId?: string | null }[] }[]) {
    errors += file.errorCount ?? 0;
    warnings += file.warningCount ?? 0;
    for (const m of file.messages ?? []) if (m.ruleId) rules.set(m.ruleId, (rules.get(m.ruleId) ?? 0) + 1);
  }
  const topRules = Object.fromEntries([...rules].sort((a, b) => b[1] - a[1]).slice(0, 10));
  return { reportType: "lint", errors, warnings, details: { files: report.length, topRules } };
}

/** `pnpm audit --json` / `npm audit --json` : `metadata.vulnerabilities`. */
export function parseAudit(report: unknown): QualityReportPayload | null {
  const v = (report as { metadata?: { vulnerabilities?: Record<string, number> } } | null)?.metadata?.vulnerabilities;
  if (!v) return null;
  return {
    reportType: "audit",
    vulnCritical: v.critical ?? 0,
    vulnHigh: v.high ?? 0,
    vulnModerate: v.moderate ?? 0,
    vulnLow: (v.low ?? 0) + (v.info ?? 0),
  };
}

/** Sortie texte de `tsc --noEmit` : une erreur par ligne `error TS…`. */
export function parseTypecheck(output: string): QualityReportPayload {
  return { reportType: "typecheck", errors: (output.match(/error TS\d+/g) ?? []).length };
}
