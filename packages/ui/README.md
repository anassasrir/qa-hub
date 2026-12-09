# @anassasrir/qa-hub-ui

Interface de qa-hub, prête à monter dans une app Next (App Router) : mise en page, pages et route
handlers, branchés sur la base via les repositories de `@anassasrir/qa-hub-core`.

## Monter une instance

```ts
// qa-hub.ts
import { createQaHub } from "@anassasrir/qa-hub-ui/server";
import config from "./qa-hub.config";

export const qaHub = createQaHub({
  config,                 // defineConfig({...}) de @anassasrir/qa-hub-core/config
  db: () => createDb(),   // Drizzle (Neon en production, PGlite en local), ouvert au premier accès
  attachments,            // AttachmentStore : Vercel Blob, disque en local…
});
```

Chaque fichier `app/` réexporte ce dont il a besoin :

| Fichier | Contenu |
| --- | --- |
| `app/layout.tsx` | `export const metadata = qaHub.metadata; export default qaHub.Layout;` |
| `app/page.tsx` | `export default qaHub.pages.Home;` (redirige vers le tableau de bord) |
| `app/<page>/page.tsx` | `qaHub.pages.Dashboard`, `History`, `Compare`, `Details`, `TestPlan`, `Bugs`, `Quality`, `Generator` |
| `app/api/ingest/runs/route.ts` | `export const POST = qaHub.routes.ingestRuns;` |
| `app/api/ingest/quality/route.ts` | `export const POST = qaHub.routes.ingestQuality;` |
| `app/api/attachments/[...key]/route.ts` | `export const GET = qaHub.routes.getAttachment;` |
| `app/api/cron/trackers/route.ts` | `export const GET = qaHub.routes.cronTrackers;` |
| `app/api/generate-gherkin/route.ts` | `export const POST = qaHub.routes.generateGherkin;` |

Les pages sont dynamiques (`export const dynamic = "force-dynamic"`). Une page désactivée dans
`features` répond 404.

`next.config.ts` doit compiler les packages (publiés en TypeScript) :
`transpilePackages: ["@anassasrir/qa-hub-ui", "@anassasrir/qa-hub-core"]`.

La feuille globale importe Tailwind v4 puis les styles du package :

```css
@import "tailwindcss";
@import "@anassasrir/qa-hub-ui/styles.css";
```

Les migrations se lancent hors de Next, depuis `@anassasrir/qa-hub-core/migrations`.

Exemple complet : `apps/playground`.

## Thèmes et page /design

`branding.theme` choisit un thème : `classic` (défaut), `ocean`, `contrast` ou `dark`.
`branding.colors` surcharge les couleurs du thème (`primary`, `accent`, `passed`, `failed`,
`flaky`, `skipped`, `empty`).

```ts
branding: { name: "Acme QA", theme: "dark", colors: { primary: "#7c3aed" } },
```

La mise en page pose les variables `--qa-*` et redéfinit la palette neutre de Tailwind
(`--color-slate-*`, `--color-white`). Chaque couleur se décline en `-soft` (fond teinté),
`-border` et `-strong` (texte, contraste AA garanti). Dans un composant :
`bg-(--qa-passed-soft) text-(--qa-passed-strong)`.

La page `/design` (`qaHub.pages.Design`, désactivable avec `features.design`) montre les couleurs,
leurs contrastes, la typographie, les composants et les graphiques dans chaque thème. Elle est
hors menu et non indexée.
