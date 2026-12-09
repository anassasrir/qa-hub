# Publier une version

Les trois packages publiés partagent une seule version, celle du `package.json` racine (SemVer) :

| Package | Contenu |
| --- | --- |
| `@anassasrir/qa-hub-core` | configuration, base de données, ingestion, trackers (sources TypeScript) |
| `@anassasrir/qa-hub-ui` | pages, composants et route handlers Next (sources TypeScript) |
| `@anassasrir/qa-hub-reporter` | CLI de CI, compilée dans `dist/` |

`core` et `ui` sont livrés en TypeScript : l'instance les compile avec `transpilePackages` dans
`next.config.ts` (voir `apps/playground`).

## Processus

1. Dans une PR, monter la même version dans `package.json` et `packages/{core,ui,reporter}/package.json`
   (`fix` → patch, `feat` → mineure, rupture → majeure ; tant qu'on est en `0.x`, une rupture monte la
   mineure).
2. Fusionner la PR. Après la CI verte sur `main`, le workflow `release` :
   - vérifie que les quatre versions sont identiques ;
   - s'arrête si le tag `vX.Y.Z` existe déjà ;
   - publie les packages sur GitHub Packages (`pnpm -r publish`, qui ignore les versions déjà publiées) ;
   - crée le tag et la release GitHub `vX.Y.Z`, avec les notes générées depuis les PR.

Une relance après un échec partiel est sans risque : rien n'est republié.

## Installer les packages dans une instance

GitHub Packages exige un jeton, même pour lire. Dans le dépôt de l'instance :

```ini
# .npmrc
@anassasrir:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NPM_TOKEN}
```

En local, `NPM_TOKEN` est un jeton GitHub avec le droit `read:packages`. En CI GitHub Actions, c'est
`secrets.GITHUB_TOKEN` avec la permission `packages: read`, une fois le dépôt autorisé dans les
réglages du package (*Manage Actions access*). Sur Vercel, c'est une variable d'environnement.
