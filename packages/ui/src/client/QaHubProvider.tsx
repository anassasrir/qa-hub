"use client";

import React, { createContext, useContext } from "react";
import { THEME } from "../lib/utils";
import type { PublicConfig } from "../public-config";

const QaHubContext = createContext<PublicConfig | null>(null);

/** Aligne les couleurs de statut des graphiques sur celles de la configuration. */
function applyThemeColors(config: PublicConfig) {
  const { colors } = config.branding;
  THEME.colors.passed = colors.passed;
  THEME.colors.failed = colors.failed;
  THEME.colors.flaky = colors.flaky;
  THEME.colors.skipped = colors.skipped;
  THEME.colors.blue = colors.primary;
}

export function QaHubProvider({ config, children }: { config: PublicConfig; children: React.ReactNode }) {
  applyThemeColors(config);
  return <QaHubContext.Provider value={config}>{children}</QaHubContext.Provider>;
}

/** Configuration publique de l'instance. */
export function useQaHubConfig(): PublicConfig {
  const config = useContext(QaHubContext);
  if (!config) throw new Error("useQaHubConfig doit être utilisé sous <QaHubProvider>");
  return config;
}

/** Libellé d'un projet, ou son slug s'il n'est plus dans la configuration. */
export function useProjectLabel() {
  const { projects } = useQaHubConfig();
  return (slug: string) => projects.find((p) => p.slug === slug)?.label ?? slug;
}
