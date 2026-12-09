# Qualité : gates et protection de branche

`pnpm check` reproduit la CI en local : types, lint, tests avec couverture, tests des outils, build.

## Ce que vérifie la CI (`.github/workflows/ci.yml`)

| Gate | Commande | Échoue si |
| --- | --- | --- |
| Commits de la PR | `pnpm lint:commits origin/main` | sujet non conventionnel, plus de 100 caractères, attribution d'un outil d'IA |
| Dépendances | `pnpm audit --audit-level=high` | vulnérabilité haute ou critique |
| Secrets | gitleaks sur tout l'historique | secret détecté |
| Types | `pnpm typecheck` | erreur `tsc` |
| Lint | `pnpm lint` | une erreur ou un avertissement (`--max-warnings=0`) |
| Tests unitaires | `pnpm test:coverage` | test en échec ou couverture sous le seuil |
| Outils | `pnpm test:tools` | test `node --test` en échec |
| Build | `pnpm build` | build du reporter ou du playground en échec |
| E2E | `pnpm test:e2e` | une page du playground ne se comporte plus comme attendu |

## Seuils de couverture

Les seuils sont dans `packages/*/vitest.config.ts`. Ils fonctionnent en cliquet : on les relève quand
la couverture progresse, on ne les baisse jamais.

## Protection de `main`

PR obligatoire, check requis `ci` en mode strict (branche à jour), règles appliquées aux
administrateurs, ni force-push ni suppression, conversations résolues avant fusion. Les PR de
correctifs de sécurité et de Dependabot sont fusionnées automatiquement quand la CI est verte.
