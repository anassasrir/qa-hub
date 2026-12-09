import { defineConfig } from "@anassasrir/qa-hub-core/config";

/**
 * Configuration de démonstration (données fictives : `pnpm seed`). Une instance réelle remplace
 * ce fichier par le sien : c'est la seule adaptation nécessaire.
 */
export default defineConfig({
  branding: { name: "QA Hub Playground", colors: { primary: "#4f46e5" } },
  environments: [
    { id: "staging", label: "Recette" },
    { id: "production", label: "Production" },
  ],
  projects: [
    {
      slug: "demo",
      label: "Boutique",
      repo: "acme/demo",
      environments: ["staging", "production"],
      defaultEnvironment: "staging",
    },
    { slug: "vitrine", label: "Site vitrine", repo: "acme/vitrine", defaultEnvironment: "production" },
  ],
  tracker: { type: "github", repo: "acme/demo" },
  features: { generator: true },
});
