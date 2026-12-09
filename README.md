# 🚀 QA-Hub

> **Framework d'automatisation QA Entreprise, Starter Kit Agentique & Dashboard Marque Blanche.**

`qa-hub` est un monorepo agnostique conçu pour déployer une infrastructure d'assurance qualité logicielle complète, moderne et hautement automatisée chez n'importe quel client en quelques minutes.


## 💡 Pourquoi qa-hub

Pendant plusieurs années, j'ai mené l'assurance qualité de projets très différents, pour plusieurs clients, avec à chaque fois des contextes, des équipes et des besoins propres. J'y ai utilisé de nombreux outils tiers : gestionnaires de tests, tableaux de bord de CI, rapports Playwright, outils de suivi des anomalies.

Aucun ne répondait complètement à ce qui était attendu. Certains étaient trop rigides pour s'adapter à un nouveau contexte, d'autres ne reliaient pas les résultats de tests aux tickets, aucun ne donnait une vue unique et fiable de la qualité sur plusieurs projets à la fois.

J'ai donc construit mon propre outil pour répondre à ces manques : un socle **white label**, vide par défaut, qu'on adapte à chaque projet par configuration plutôt qu'en modifiant le code.

---

## 🌟 Piliers Fondateurs

1. **Isolation Multi-Projets par Fichiers JSON (`projects/*.json`)** :  
   Ajoutez un nouveau client ou projet sans modifier le code source du framework. Définissez son issue tracker (Jira, Linear, Azure), ses scopes Git, ses environnements cibles et son fournisseur CI.
2. **Dashboard Marque Blanche (`apps/playground`)** :  
   Centre de pilotage visuel (Next.js) intégrant le branding client dynamique (couleurs, logos), radar d'instabilité (flakiness), plan de test vivant, et ingestion de rapports multi-CI (GitHub Actions, GitLab CI, Azure Pipelines, Local).
3. **Moteur d'Automatisation Playwright (`packages/playwright-tests`)** :  
   Architecture industrielle POM/COM (Page & Component Object Model), gestion multi-environnements, fixtures avancées et moteur de tests visuels.
4. **Agents QA (dépôt dédié)** :  
   Les agents qui accompagnent le cycle de test (initialisation d'un projet, CI, écriture, réparation et validation des tests) sont maintenus dans un dépôt séparé, partagé entre les projets.
5. **Gouvernance Git & Traçabilité Complète** :  
   Conventional Commits et vérifications de branches automatisées par Husky, alignées sur les règles de chaque projet.

---

## 📂 Structure du Monorepo

```
qa-hub/
├── apps/
│   └── playground/               # Instance de démonstration (Next.js) : config exemple, données fictives, E2E
├── packages/
│   └── playwright-tests/         # Suite universelle de tests Playwright E2E
├── projects/                     # Configurations isolées par client / projet
│   └── demo-ecommerce.json       # Projet de démonstration
├── schemas/                      # Schémas de validation JSON
├── tools/                        # Outils internes (CLI Scaffolder, CI sync)
├── docs/                         # Documentation officielle du framework
├── package.json
└── pnpm-workspace.yaml
```

---

## ⚡ Démarrage Rapide

### Prérequis
- **Node.js** >= 20.0.0
- **pnpm** >= 9.0.0

### Installation
```bash
# Cloner le repository
git clone <votre-repo-url> qa-hub
cd qa-hub

# Installer les dépendances du monorepo
pnpm install
```

### Lancer la suite de test démo
```bash
pnpm test
```

### Lancer le Dashboard QA
```bash
pnpm playground:dev
```

Accédez à `http://localhost:3000` : l'instance de démonstration (`apps/playground`) monte les pages
de `@anassasrir/qa-hub-ui` sur une base PGlite locale. Pour la remplir, envoyez-lui un run avec le
reporter :

```bash
QA_HUB_URL=http://localhost:3000 pnpm --filter @anassasrir/qa-hub-reporter demo
```

### Vérifier le code
```bash
pnpm typecheck        # types de tous les paquets
pnpm lint             # ESLint
pnpm test:ui          # tests de l'interface (Vitest)
pnpm test:core        # tests du moteur (Vitest, PGlite)
pnpm test:reporter    # tests du reporter
```

Ces commandes tournent dans la CI à chaque pull request.

---

## 📖 Documentation Officielle

Consultez le dossier [`docs/`](./docs/README.md) pour accéder à l'ensemble des guides :
* [Architecture Globale](./docs/index.md)
* [Ajouter un Nouveau Client/Projet](./docs/projects-and-clients/adding-a-project.md)
* [Marque Blanche & Personnalisation du Dashboard](./docs/qa-dashboard/white-label-guide.md)
* [Intégration CI/CD](./docs/devops-ci-cd/index.md)
