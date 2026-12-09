# 06 - Guide Marque Blanche & Architecture du QA-Dashboard

Le composant **`qa-dashboard`** est conçu pour fonctionner en **marque blanche (White-Label)** et s'adapter à n'importe quel client.

---

## 🖥️ Les 8 Modules & Pages Intégrés

Le dashboard regroupe les pages suivantes :

| Route | Page | Description & Composants |
| :--- | :--- | :--- |
| **`/dashboard`** | **Tableau de Bord** | Vue d'ensemble, Radar d'échecs (`FailureRadar`), Radar de flakiness (`FlakinessRadar`), Tendance d'activité (`ActivityTrendChart`), Camembert des statuts (`TestResultPieChart`) et matrice globale par projet (`GlobalStatusBoard`). |
| **`/history`** | **Historique des Runs** | Chronologie complète de toutes les exécutions locales et CI avec filtres par date, statut et durée. |
| **`/compare`** | **Comparateur de Runs** | Analyse différentielle (`ComparisonSummaryChart`) entre deux exécutions pour identifier les régressions ou améliorations. |
| **`/details`** | **Dernier Run** | Vue granulaire test par test avec stacktraces, logs détaillés, captures d'écran sur échec et vidéos d'exécution. |
| **`/testplan`** | **Plan de Test Vivant** | Cartographie vivante de toutes les spécifications Playwright du code source avec catégories et tags fonctionnels. |
| **`/bugs`** | **Bugs** | Tickets liés aux tests (tags `@bug:123`), MTTR et bugs ouverts quand le tracker est lu (GitHub). |
| **`/quality`** | **Qualité & Couverture** | Couverture, lint, typage et audit envoyés par le reporter, avec leur tendance. |
| **`/generator`** | **Générateur Gherkin** | Outil interactif d'aide à la conception de scénarios de test assisté par IA. |

---

## 🎨 Personnalisation Marque Blanche

Toute la personnalisation passe par le `qa-hub.config.ts` de l'instance, validé au démarrage :

- `branding` : nom affiché, logo, favicon, langue et couleurs (`primary` pour la navigation et les
  boutons, `passed` / `failed` / `flaky` / `skipped` pour les graphiques) ;
- `projects[]` : projets proposés par le sélecteur, avec leurs environnements ;
- `features` : pages affichées (la page de régression visuelle arrivera en phase 2).

Les couleurs deviennent des variables CSS (`--qa-primary`, `--qa-passed`…) ; la feuille de l'instance
importe Tailwind puis `@anassasrir/qa-hub-ui/styles.css`.

---

## ⚡ Commandes

```bash
# Démarrer en mode développement
pnpm dashboard:dev

# Compiler pour la production
pnpm dashboard:build

# Lancer la version compilée
pnpm dashboard:start
```
Accessible par défaut sur [http://localhost:3000](http://localhost:3000).
