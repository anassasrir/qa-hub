import React from "react";
import { render as rtlRender, type RenderOptions } from "@testing-library/react";
import { QaHubProvider } from "../client/QaHubProvider";
import type { PublicConfig } from "../public-config";

export * from "@testing-library/react";

/** Configuration publique des tests : un projet de démonstration et deux environnements. */
export const testConfig: PublicConfig = {
  branding: {
    name: "QA Engineering Hub",
    locale: "fr",
    dateFormat: "dd/MM/yyyy",
    colors: {
      primary: "#2563eb",
      accent: "#f59e0b",
      passed: "#76b09a",
      failed: "#933f4d",
      flaky: "#e6b35f",
      skipped: "#a3a3a3",
    },
  },
  environments: [
    { id: "dev", label: "Dev" },
    { id: "staging", label: "Staging" },
  ],
  projects: [{ slug: "demo-ecommerce", label: "Demo Store QA Hub", environments: [], defaultEnvironment: "staging" }],
  features: {
    dashboard: true,
    history: true,
    details: true,
    compare: true,
    quality: true,
    visual: true,
    testplan: true,
    bugs: true,
    generator: true,
  },
  thresholds: {
    passRate: { ok: 95, warning: 80 },
    coverage: { ok: 75, warning: 50 },
    flakinessWindowDays: 30,
    trendRuns: 20,
  },
};

/** `render` de Testing Library, sous un `QaHubProvider` (configuration de test par défaut). */
export function render(
  ui: React.ReactElement,
  options: RenderOptions & { config?: PublicConfig } = {},
) {
  const { config = testConfig, ...rest } = options;
  return rtlRender(ui, {
    wrapper: ({ children }) => <QaHubProvider config={config}>{children}</QaHubProvider>,
    ...rest,
  });
}
