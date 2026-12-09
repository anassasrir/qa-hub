import assert from "node:assert/strict";
import { test } from "node:test";
import { lintMessage } from "./commit-lint.mjs";

test("accepte un commit conventionnel, avec ou sans scope", () => {
  assert.deepEqual(lintMessage("feat(ui): ajoute la page bugs"), []);
  assert.deepEqual(lintMessage("fix!: corrige l'ingestion\n\nBREAKING CHANGE: nouveau schéma"), []);
});

test("refuse un type inconnu ou un sujet vide", () => {
  assert.equal(lintMessage("feature: ajoute").length, 1);
  assert.equal(lintMessage("feat: ").length, 1);
  assert.equal(lintMessage("ajoute la page").length, 1);
});

test("refuse un sujet de plus de 100 caractères", () => {
  assert.match(lintMessage(`docs: ${"a".repeat(100)}`)[0], /100 maximum/);
});

test("refuse une attribution d'outil d'IA", () => {
  const problems = lintMessage("feat: ajoute\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
  assert.match(problems[0], /IA/);
  assert.equal(lintMessage("docs: x\n\nGenerated with un outil").length, 1);
});

test("laisse passer les commits de fusion et de revert générés par git", () => {
  assert.deepEqual(lintMessage("Merge branch 'main' into feat/x"), []);
  assert.deepEqual(lintMessage('Revert "feat: ajoute"'), []);
});
