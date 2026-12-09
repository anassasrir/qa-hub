# Spec : socle white label (core, base, ingestion, trackers)

- **Date :** 2026-12-09
- **Statut :** validée

## Problème

Le dashboard est présenté comme une marque blanche, mais :

- il lit des fichiers JSON sur disque, au moment du build ;
- sa configuration est éclatée entre plusieurs registres ;
- il contient des valeurs codées en dur : URLs, canal Slack, chemins ;
- il n'a pas de base de données.

Pour l'adapter à un nouveau contexte, il faut donc modifier le code.

## Objectif

qa-hub devient un **produit vide**. Il fournit :

- le moteur ;
- l'interface ;
- le schéma de configuration, avec toutes les clés possibles ;
- le modèle de données ;
- l'ingestion ;
- les adapters de trackers.

Il ne contient **aucun** projet, aucune donnée et aucun branding client.

Chaque déploiement est une **instance** : un repo séparé, nommé `<client>-qa-hub` par convention. Une instance contient uniquement :

- `qa-hub.config.ts` ;
- une coquille Next qui monte les pages fournies ;
- sa configuration d'hébergement. Les migrations sont livrées par le core ; l'instance les applique avec le pilote de son choix.

## Découpage

| Package | Rôle |
| --- | --- |
| `@anassasrir/qa-hub-core` | Config (zod, `defineConfig`), schéma Drizzle Postgres, repositories, ingestion, trackers, notifications |
| `@anassasrir/qa-hub-ui` | Composants, pages et route handlers prêts à monter dans une app Next |
| `@anassasrir/qa-hub-reporter` | CLI pour la CI : lit les rapports JSON et les pousse vers l'instance ; ne fait jamais échouer le pipeline |
| `apps/playground` | Instance de démonstration (config exemple, données fictives), support des tests E2E |

## Configuration

Un seul fichier, validé par zod. Le JSON Schema est généré à partir du schéma zod, pour l'autocomplétion dans l'IDE.

| Clé | Contenu |
| --- | --- |
| `branding` | Nom, logo, favicon, tokens de couleur, locale, format de date |
| `projects[]` | Slug, libellé, repo, environnements, branches autorisées, règles de catégorie, surcharge du tracker, archivage |
| `environments` | Libellés et ordre d'affichage |
| `tracker` | Union discriminée par `type` (voir plus bas) |
| `ingest` | Variable d'environnement du secret de chaque projet, taille maximale du payload, politique de stockage des pièces jointes |
| `retention` | Mois de détail conservés, agrégats |
| `thresholds` | Seuils de réussite, paliers de couverture, fenêtre de flakiness, nombre de runs dans les tendances |
| `features` | Activation de chaque page |
| `notifications` | Slack, Discord ou webhook générique ; déclencheurs |
| `auth` | Fournisseur et allowlist |

La configuration ne contient **jamais de secret**. Elle nomme seulement la variable d'environnement qui le porte (`tokenEnv`, `secretEnv`, `webhookEnv`).

## Modèle de données (Postgres, Drizzle)

Principes :

- **Le nettoyage se fait une seule fois, à l'écriture.** L'interface lit des données déjà propres.
- **Un test a une identité stable :** le triplet (projet, fichier, titre). C'est ce qui permet l'historique par test et la mesure de la flakiness.
- **Chaque run a une clé naturelle :** (projet, fournisseur CI, identifiant du run). Rejouer un run ne crée pas de doublon, et un même run CI peut publier pour plusieurs projets d'un monorepo sans qu'ils s'écrasent.
- **L'ingestion est idempotente.** Une seule transaction fait l'upsert du run et des cas de test, supprime puis réinsère les résultats, et met à jour l'état de synchronisation.
- **Colonnes typées pour ce qui est filtré ou agrégé.** Le JSONB est réservé aux détails propres à un outil.
- **Aucun fichier en base.** Les pièces jointes vont dans un stockage objet et la base ne garde que leur clé.
- **Les énumérations sont en `text` + `CHECK`.** Les identifiants sont des `bigint identity`.

Tables de la phase 1 :

- `projects`
- `test_cases`
- `test_runs`
- `test_results`
- `test_attempts`
- `test_steps`
- `attachments`
- `quality_snapshots`
- `issues`
- `test_issue_links`
- `sync_state`

Tables de la phase 2 :

- `triage_events` (append-only), lue à travers une vue de statut effectif ;
- `quarantines` ;
- `visual_diffs`.

## Ingestion

- **`POST /api/ingest/runs`** et **`POST /api/ingest/quality`** :
  - authentification `Bearer`, avec un secret par projet comparé en temps constant ;
  - validation zod ;
  - taille de payload bornée.
- **Normalisation :**
  - statuts ;
  - suppression des codes ANSI ;
  - erreurs tronquées à 16 Ko ;
  - pourcentages en texte convertis en nombres ;
  - noms de navigateur.
- **Liens test ↔ ticket :** ils sont déduits des tags des tests (par exemple `@bug:123`), selon les `tagPrefixes` et le `ticketRegex` du tracker. Aucune liste n'est maintenue à la main.

## Trackers

```ts
interface IssueTracker {
  capabilities: { read: boolean; create: boolean; comment: boolean };
  buildUrl(id: string): string | null;
  listIssues?(since?: Date): AsyncIterable<NormalizedIssue>; // isBug distingue les bugs
  createIssue?(input: NewIssue): Promise<NormalizedIssue>;
}
```

- **Types configurables :**
  - `github`, `gitlab`, `jira`, `linear`, `azure-boards` ;
  - `trello`, `asana`, `clickup`, `youtrack`, `shortcut`, `redmine`, `mantis` ;
  - `gitea`, `monday`, `notion`, `zendesk` ;
  - `internal`, `none`.
- **`github`** est implémenté entièrement :
  - lecture des issues (les pull requests sont écartées), regroupement des statuts en `todo`, `in_progress` ou `done`, `statusMapping` prioritaire ;
  - synchronisation incrémentale par cron (`Authorization: Bearer $CRON_SECRET`), un dépôt partagé n'étant lu qu'une fois ;
  - création optionnelle d'une issue sur un échec (`autoCreateOnFailure`), une seule tant que le bug lié reste ouvert, 10 au plus par run.
- **Les autres types** passent par `createLinkOnlyTracker`. Les liens et les tags fonctionnent, mais `read` vaut `false`, donc l'interface masque les métriques de bugs. Ajouter un adapter reviendra à implémenter `listIssues`.
- **`internal`** arrive en phase 2.

## Hors périmètre

- Adapters de lecture pour les trackers autres que GitHub.
- Triage, quarantaine, approbation de baselines visuelles.
- Multi-tenant dans une seule instance : une instance correspond à une configuration.

## Vérification

- **Tests Vitest :**
  - configuration : cas valides et invalides, chaque variante de tracker ;
  - normalisation, à partir de fixtures de rapports Playwright et Vitest ;
  - repositories sur PGlite ;
  - idempotence : un run ingéré deux fois donne le même état.
- **Tests E2E du playground :** ingestion d'un rapport réel, puis parcours de toutes les pages.
