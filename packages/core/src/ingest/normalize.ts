/**
 * Nettoyage des données à l'écriture : l'interface ne lit que des valeurs déjà propres.
 */
import type { TestStatus } from "../db/schema";

/** Taille maximale conservée pour un message d'erreur ou une pile (16 Kio). */
export const MAX_ERROR_LENGTH = 16 * 1024;

// Séquences CSI et OSC (couleurs, liens de terminal).
// eslint-disable-next-line no-control-regex
const ANSI = /[\u001b\u009b](?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\))/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

/** Tronque un texte à `max` caractères, en le signalant. */
export function truncate(text: string, max = MAX_ERROR_LENGTH): string {
  if (text.length <= max) return text;
  const marker = "\n… [tronqué]";
  return text.slice(0, max - marker.length) + marker;
}

/** Message d'erreur prêt à stocker : sans ANSI, tronqué ; `null` s'il est vide. */
export function cleanError(text: string | null | undefined): string | null {
  if (!text) return null;
  const cleaned = truncate(stripAnsi(text).trim());
  return cleaned.length ? cleaned : null;
}

const STATUS_ALIASES: Record<string, TestStatus> = {
  // Statuts communs et Playwright (résultat d'une tentative).
  passed: "passed",
  pass: "passed",
  failed: "failed",
  fail: "failed",
  timedout: "timed_out",
  timed_out: "timed_out",
  timeout: "timed_out",
  skipped: "skipped",
  skip: "skipped",
  interrupted: "interrupted",
  // Playwright (issue d'un test, toutes tentatives confondues).
  expected: "passed",
  unexpected: "failed",
  flaky: "flaky",
  // Vitest / Jest.
  todo: "skipped",
  pending: "skipped",
  disabled: "skipped",
};

/** Statut normalisé, ou `null` si la valeur est inconnue. */
export function normalizeStatus(raw: string): TestStatus | null {
  return STATUS_ALIASES[raw.trim().toLowerCase().replace(/[\s-]/g, "")] ?? null;
}

const BROWSER_ALIASES: Record<string, string> = {
  chrome: "chromium",
  "desktop-chrome": "chromium",
  "google-chrome": "chromium",
  "desktop-firefox": "firefox",
  safari: "webkit",
  "desktop-safari": "webkit",
};

/**
 * Nom de projet de navigateur homogène : minuscules en kebab-case, alias usuels ramenés au
 * moteur (`Desktop Chrome` → `chromium`). Les projets distincts (`Mobile Safari`) le restent.
 */
export function normalizeBrowserProject(raw: string | null | undefined): string {
  const name = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return BROWSER_ALIASES[name] ?? name;
}

/** Pourcentage en nombre (0–100) depuis `85.5`, `"85.5%"` ou `"85,5 %"` ; `null` si invalide. */
export function parsePercent(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value.trim().replace(/\s*%$/, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 100) / 100;
}
