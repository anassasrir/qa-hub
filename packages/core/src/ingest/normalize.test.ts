import { describe, expect, it } from "vitest";
import { defineConfig } from "../config";
import { buildIssueUrl } from "../trackers/url";
import {
  cleanError,
  MAX_ERROR_LENGTH,
  normalizeBrowserProject,
  normalizeStatus,
  parsePercent,
  stripAnsi,
  truncate,
} from "./normalize";
import { parseIssueTags } from "./tags";

describe("normalisation", () => {
  it("retire les codes ANSI (couleurs et liens de terminal)", () => {
    expect(stripAnsi("\u001b[31mExpected\u001b[39m \u001b[1m1\u001b[22m")).toBe("Expected 1");
    expect(stripAnsi("\u001b]8;;https://x.dev\u0007lien\u001b]8;;\u0007")).toBe("lien");
  });

  it("tronque les erreurs à 16 Kio en le signalant", () => {
    const long = "x".repeat(MAX_ERROR_LENGTH + 10);
    const out = truncate(long);
    expect(out).toHaveLength(MAX_ERROR_LENGTH);
    expect(out.endsWith("[tronqué]")).toBe(true);
    expect(truncate("court")).toBe("court");
    expect(cleanError("  \u001b[2m  \u001b[22m ")).toBeNull();
    expect(cleanError(null)).toBeNull();
  });

  it.each([
    ["passed", "passed"],
    ["expected", "passed"],
    ["pass", "passed"],
    ["unexpected", "failed"],
    ["FAIL", "failed"],
    ["timedOut", "timed_out"],
    ["timed-out", "timed_out"],
    ["flaky", "flaky"],
    ["todo", "skipped"],
    ["pending", "skipped"],
    ["interrupted", "interrupted"],
  ])("ramène le statut « %s » à %s", (raw, expected) => {
    expect(normalizeStatus(raw)).toBe(expected);
  });

  it("refuse un statut inconnu", () => {
    expect(normalizeStatus("ok")).toBeNull();
  });

  it("homogénéise les noms de projets de navigateur sans fusionner les projets distincts", () => {
    expect(normalizeBrowserProject("Desktop Chrome")).toBe("chromium");
    expect(normalizeBrowserProject("chromium")).toBe("chromium");
    expect(normalizeBrowserProject("Desktop Safari")).toBe("webkit");
    expect(normalizeBrowserProject("Mobile Safari")).toBe("mobile-safari");
    expect(normalizeBrowserProject(undefined)).toBe("");
  });

  it("convertit les pourcentages écrits en texte", () => {
    expect(parsePercent("85.5%")).toBe(85.5);
    expect(parsePercent("85,25 %")).toBe(85.25);
    expect(parsePercent(72.345)).toBe(72.35);
    expect(parsePercent("120%")).toBeNull();
    expect(parsePercent("n/a")).toBeNull();
  });
});

describe("tags d'issues", () => {
  const github = defineConfig({ tracker: { type: "github", repo: "acme/shop" } }).tracker;

  it("lit les tags et les jetons du titre selon les préfixes du tracker", () => {
    expect(parseIssueTags(github, ["@smoke", "@bug:12", "@issue:#34"], "Panier @bug:12 @story:7")).toEqual([
      { id: "12", kind: "bug" },
      { id: "34", kind: "bug" },
    ]);
  });

  it("déduit la nature du lien depuis le préfixe", () => {
    const tracker = defineConfig({
      tracker: { type: "jira", baseUrl: "https://acme.atlassian.net", tagPrefixes: ["@bug:", "@story:", "@epic:"] },
    }).tracker;
    expect(parseIssueTags(tracker, ["@story:QA-1", "@epic:QA-2", "@bug:QA-3"])).toEqual([
      { id: "QA-1", kind: "story" },
      { id: "QA-2", kind: "epic" },
      { id: "QA-3", kind: "bug" },
    ]);
  });

  it("ignore les identifiants qui ne respectent pas ticketRegex", () => {
    const tracker = defineConfig({
      tracker: { type: "jira", baseUrl: "https://acme.atlassian.net", ticketRegex: "[A-Z]+-\\d+" },
    }).tracker;
    expect(parseIssueTags(tracker, ["@bug:QA-12", "@bug:12", "@bug:qa-1"])).toEqual([{ id: "QA-12", kind: "bug" }]);
  });

  it("ne lie rien sans tracker", () => {
    expect(parseIssueTags(defineConfig({}).tracker, ["@bug:1"])).toEqual([]);
  });
});

describe("URL d'une issue", () => {
  it("applique le modèle par défaut du tracker", () => {
    const { tracker } = defineConfig({ tracker: { type: "github", repo: "acme/shop" } });
    expect(buildIssueUrl(tracker, "12")).toBe("https://github.com/acme/shop/issues/12");
    const jira = defineConfig({ tracker: { type: "jira", baseUrl: "https://acme.atlassian.net/" } }).tracker;
    expect(buildIssueUrl(jira, "QA-1")).toBe("https://acme.atlassian.net/browse/QA-1");
  });

  it("prend le dépôt du projet quand le tracker n'en a pas", () => {
    const { tracker } = defineConfig({ tracker: { type: "github" } });
    expect(buildIssueUrl(tracker, "3", "acme/blog")).toBe("https://github.com/acme/blog/issues/3");
    expect(buildIssueUrl(tracker, "3")).toBeNull();
  });

  it("respecte un modèle personnalisé", () => {
    const { tracker } = defineConfig({
      tracker: { type: "linear", baseUrl: "https://linear.app/acme", issueUrlTemplate: "{baseUrl}/issue/{id}/details" },
    });
    expect(buildIssueUrl(tracker, "ENG-4")).toBe("https://linear.app/acme/issue/ENG-4/details");
  });

  it("n'a pas d'URL pour les trackers internes ou absents", () => {
    expect(buildIssueUrl(defineConfig({ tracker: { type: "internal" } }).tracker, "1")).toBeNull();
    expect(buildIssueUrl(defineConfig({}).tracker, "1")).toBeNull();
  });
});
