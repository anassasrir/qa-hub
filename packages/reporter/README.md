# @anassasrir/qa-hub-reporter

CLI sans dépendance qui envoie les résultats d'une CI à une instance qa-hub : tests (Playwright,
Vitest ou Jest), couverture, ESLint, audit des dépendances et typecheck.

**Il ne fait jamais échouer le pipeline** : rapport absent, instance injoignable ou jeton refusé
sont journalisés, et la commande sort avec le code 0 (sauf `--strict`).

## Utilisation

```sh
QA_HUB_URL=https://qa.example.com QA_HUB_TOKEN=*** QA_HUB_PROJECT=mon-projet npx @anassasrir/qa-hub-reporter
```

| Variable | Rôle |
| --- | --- |
| `QA_HUB_URL` | URL de l'instance qa-hub |
| `QA_HUB_TOKEN` | Secret d'ingestion du projet (`QA_HUB_INGEST_SECRET_<SLUG>` côté instance). Jamais en argument. |
| `QA_HUB_PROJECT` | Slug du projet dans la config de l'instance |
| `QA_HUB_ENVIRONMENT` | Environnement testé (facultatif) |
| `QA_HUB_ATTACHMENTS` | `none`, `failures-only` (défaut) ou `all` |
| `QA_HUB_RUN_ID` / `QA_HUB_RUN_SUFFIX` | Impose l'identifiant du run / le distingue (shards d'un même job) |
| `QA_HUB_BRANCH` | Impose la branche (utile en local) |
| `QA_HUB_MAX_PAYLOAD_BYTES` | Taille maximale envoyée (défaut 4,5 Mio, sous la limite de l'instance) |

`qa-hub-reporter --help` liste les options et les chemins des rapports.

## Rapports lus

| Fichier par défaut | Produit par |
| --- | --- |
| `test-results/playwright.json` | `reporter: [["json", { outputFile: "test-results/playwright.json" }]]` |
| `test-results/vitest.json` | `vitest run --reporter=json --outputFile=test-results/vitest.json` |
| `coverage/coverage-summary.json` | `coverage: { reporter: ["json-summary"] }` |
| `test-results/eslint.json` | `eslint . --format json --output-file test-results/eslint.json` |
| `test-results/audit.json` | `pnpm audit --json > test-results/audit.json` |
| `test-results/typecheck.txt` | `tsc --noEmit > test-results/typecheck.txt` |

Les tests Playwright et Vitest d'un même job forment un seul run. Le run est identifié par la CI
(GitHub Actions, GitLab CI, Azure Pipelines) : relancer un job remplace son run au lieu de le
dupliquer. Si le payload dépasse la taille maximale, les pièces jointes les plus lourdes, puis les
étapes, sont retirées ; les résultats ne le sont jamais.

Modèles d'intégration : `ci-templates/` à la racine du dépôt.

## Développement

```sh
pnpm --filter @anassasrir/qa-hub-reporter test               # tests, dont un bout en bout avec l'ingestion du core
pnpm --filter @anassasrir/qa-hub-reporter demo --dry-run     # lance le mini-projet et écrit les payloads
pnpm --filter @anassasrir/qa-hub-reporter demo               # … et les envoie à http://localhost:4100
pnpm --filter @anassasrir/qa-hub-reporter fixtures:generate  # régénère les rapports de référence
```
