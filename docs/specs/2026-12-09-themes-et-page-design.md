# Thèmes et page /design

Date : 2026-12-09 · Statut : validée

## Problème

- La palette d'origine de l'interface (vert sauge, bordeaux, ocre) est écrasée par les valeurs par
  défaut du schéma de configuration, beaucoup plus saturées (`#16a34a`, `#dc2626`, `#2563eb`).
- Les couleurs neutres (≈ 580 classes `slate-*`, 100 `white`), les teintes de statut écrites en dur
  (`emerald`, `rose`, `amber`…) et le fond (`#f6f8fa`) ne sont pas des jetons : impossible de
  proposer un autre thème, a fortiori un thème sombre (règle UI-01).
- Aucun écran ne montre les composants, leurs couleurs et leurs états (règle UI-05).

## Solution

### Thèmes (core)

`branding.theme` choisit un thème prédéfini ; `branding.colors` ne contient plus que des
**surcharges** facultatives, appliquées par-dessus le thème.

| Thème | Usage |
| --- | --- |
| `classic` (défaut) | palette d'origine : succès `#76B09A`, échec `#933F4D`, instable `#E6B35F`, ignoré `#A3A3A3`, vide `#F3F4F6`, primaire `#2563EB` |
| `ocean` | variante froide (sarcelle, bleu) |
| `contrast` | contrastes renforcés (textes secondaires plus foncés, statuts plus saturés) |
| `dark` | thème sombre |

Un thème définit : `mode` (`light` / `dark`), les couleurs de marque et de statut (`primary`,
`accent`, `passed`, `failed`, `flaky`, `skipped`, `empty`), le fond de page et l'échelle neutre
(`50` à `950`, plus la couleur de surface qui remplace `white`).

### Jetons CSS (ui)

La mise en page émet, pour le thème résolu :

- `--qa-<couleur>` pour chaque couleur, plus trois dérivées par statut et pour le primaire :
  `-soft` (fond teinté), `-border` (bordure), `-strong` (texte). `-strong` est calculée pour
  atteindre un contraste AA (4,5) sur la surface ;
- `--color-slate-*` et `--color-white` : Tailwind v4 lit ces variables, donc les classes neutres
  existantes suivent le thème sans réécrire les composants ;
- `--qa-bg`, `color-scheme`.

L'en-tête garde l'échelle neutre claire d'origine (classe `qa-fixed-neutrals`) : il reste sombre
dans tous les thèmes.

`THEME` (utilisé par les graphiques et les styles en ligne) pointe vers ces variables
(`var(--qa-passed)`), et les transparences passent par `color-mix()` au lieu d'un suffixe
hexadécimal. Changer de thème ne demande donc aucun JavaScript, et un thème peut s'appliquer à une
partie de la page en posant les variables sur un conteneur.

Les classes `emerald`, `rose`, `red`, `amber`, `yellow`, `orange`, `sky`, `gray` deviennent des
jetons de statut ou neutres. Les couleurs de marque des navigateurs (Chrome, Firefox…) restent
fixes.

### Page `/design`

Page interne, hors menu, non indexée (`noindex`), activée par `features.design` (vrai par défaut).
Elle présente, pour chacun des quatre thèmes au choix :

- les couleurs de marque et de statut avec leurs dérivées et leur contraste sur la surface ;
- l'échelle neutre ;
- la typographie ;
- les composants avec leurs états : badges de statut, boutons (normal, survol, désactivé),
  sélecteur de projet, champs, cartes d'indicateurs, graphiques (répartition, tendance,
  comparaison, radars d'instabilité et d'échecs, appareils), alimentés par des données d'exemple.

Le thème choisi sur `/design` est mémorisé dans le navigateur (`localStorage`, clé `qa-hub-theme`)
et s'applique à toutes les pages, y compris après rechargement. Un script en tête de `<body>` pose
`<html data-qa-theme="…">` avant l'affichage, ce qui évite d'afficher un instant le thème de
l'instance. L'option « Instance » efface ce choix. Le thème de la config reste celui de tout
nouveau visiteur, et le choix est sans effet si `features.design` est désactivé.

## Vérification

- Core : résolution du thème (défaut `classic`, surcharges, thème inconnu refusé).
- UI : chaque paire texte/fond des quatre thèmes atteint AA (UI-02) ; CSS émis ; page `/design`.
- E2E : `/design` s'affiche sans erreur, change de thème, et les couleurs de statut du thème
  `classic` sont appliquées sur le tableau de bord ; le thème choisi sur `/design` s'applique aux
  autres pages et survit au rechargement.
