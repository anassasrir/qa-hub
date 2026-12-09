import { defineConfig } from "@anassasrir/qa-hub-core/config";

/**
 * Configuration de démonstration. Une instance réelle remplace ce fichier par le sien :
 * c'est la seule adaptation nécessaire.
 */
export default defineConfig({
  branding: { name: "QA Hub (démo)" },
  environments: [
    { id: "local", label: "Local" },
    { id: "staging", label: "Recette" },
  ],
  projects: [{ slug: "demo", label: "Démo", repo: "acme/demo", defaultEnvironment: "local" }],
  tracker: { type: "github", repo: process.env.QA_HUB_DEMO_REPO ?? "acme/demo" },
  features: { generator: true, visual: false },
});
