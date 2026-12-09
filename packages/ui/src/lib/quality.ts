/** Types de mesure de qualité envoyés par le reporter. */
export const QUALITY_TYPES = ["coverage", "lint", "typecheck", "audit"] as const;
export type QualityType = (typeof QUALITY_TYPES)[number];

/** Une mesure, du plus récent au plus ancien dans `QualityView.reports`. */
export interface QualityPoint {
  measuredAt: string;
  branch: string | null;
  commitSha: string | null;
  errors: number | null;
  warnings: number | null;
  coveragePct: number | null;
  vulnCritical: number | null;
  vulnHigh: number | null;
  vulnModerate: number | null;
  vulnLow: number | null;
  details: Record<string, unknown> | null;
  /** Écart avec la mesure précédente. */
  deltaErrors: number | null;
  deltaWarnings: number | null;
  deltaCoveragePct: number | null;
  deltaVulnHigh: number | null;
}

export interface QualityView {
  project: { slug: string; label: string };
  reports: Record<QualityType, QualityPoint[]>;
}

export type QualityStatus = "ok" | "warning" | "failed" | "unknown";

export interface QualityThresholds {
  coverage: { ok: number; warning: number };
}

/** Verdict d'une mesure : couverture selon les seuils, sinon erreurs et vulnérabilités. */
export function qualityStatus(type: QualityType, point: QualityPoint | undefined, t: QualityThresholds): QualityStatus {
  if (!point) return "unknown";
  switch (type) {
    case "coverage":
      if (point.coveragePct === null) return "unknown";
      return point.coveragePct >= t.coverage.ok ? "ok" : point.coveragePct >= t.coverage.warning ? "warning" : "failed";
    case "lint":
      return (point.errors ?? 0) > 0 ? "failed" : (point.warnings ?? 0) > 0 ? "warning" : "ok";
    case "typecheck":
      return (point.errors ?? 0) > 0 ? "failed" : "ok";
    case "audit":
      return (point.vulnCritical ?? 0) + (point.vulnHigh ?? 0) > 0
        ? "failed"
        : (point.vulnModerate ?? 0) > 0
          ? "warning"
          : "ok";
  }
}

/** Valeur principale d'une mesure, pour les cartes et les courbes. */
export function qualityValue(type: QualityType, point: QualityPoint): number | null {
  switch (type) {
    case "coverage":
      return point.coveragePct;
    case "lint":
    case "typecheck":
      return point.errors;
    case "audit":
      return (point.vulnCritical ?? 0) + (point.vulnHigh ?? 0) + (point.vulnModerate ?? 0) + (point.vulnLow ?? 0);
  }
}
