"use client";

import React, { createContext, useContext } from "react";
import type { PublicConfig } from "../public-config";

const QaHubContext = createContext<PublicConfig | null>(null);

export function QaHubProvider({ config, children }: { config: PublicConfig; children: React.ReactNode }) {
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
