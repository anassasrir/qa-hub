#!/usr/bin/env node
/**
 * Vérifie les commits d'une PR : Conventional Commits, 100 caractères maximum, aucune attribution
 * d'outil d'IA (règles GOV-02 et GOV-03 du standard d'ingénierie).
 *
 *   node tools/commit-lint/commit-lint.mjs <base>   # ex. origin/main : vérifie base..HEAD
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const TYPES = ["feat", "fix", "docs", "chore", "test", "refactor", "style", "perf", "build", "ci", "revert"];
const SUBJECT = new RegExp(String.raw`^(${TYPES.join("|")})(\([\w./-]+\))?!?: \S.*$`);
const AI_TRACE = /co-authored-by:.*(claude|anthropic|copilot|chatgpt|openai|gemini|cursor)|generated with/i;

/** Problèmes d'un message de commit (sujet puis corps), vide s'il est conforme. */
export function lintMessage(message) {
  const [subject = "", ...body] = message.split("\n");
  const problems = [];
  if (/^(Merge|Revert ")/.test(subject)) return problems;
  if (!SUBJECT.test(subject)) problems.push(`sujet non conventionnel : « ${subject} »`);
  if (subject.length > 100) problems.push(`sujet de ${subject.length} caractères (100 maximum)`);
  if (body.some((line) => AI_TRACE.test(line))) problems.push("attribution d'un outil d'IA dans le message");
  return problems;
}

function main(base) {
  if (!base) {
    console.error("Usage : commit-lint.mjs <base>");
    process.exit(2);
  }
  const log = execFileSync("git", ["log", "--format=%H%x00%B%x1e", `${base}..HEAD`], { encoding: "utf8" });
  let failed = 0;
  for (const entry of log.split("\x1e").map((e) => e.trim()).filter(Boolean)) {
    const [sha, message] = entry.split("\0");
    const problems = lintMessage(message.trim());
    if (problems.length) {
      failed++;
      console.error(`${sha.slice(0, 7)} : ${problems.join(" ; ")}`);
    }
  }
  if (failed) process.exit(1);
  console.log("Commits conformes.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv[2]);
