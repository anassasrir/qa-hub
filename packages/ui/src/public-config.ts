import type { QaHubConfig } from "@anassasrir/qa-hub-core/config";

/**
 * Partie de la configuration envoyée au navigateur. Elle ne contient ni secret ni nom de
 * variable d'environnement : seulement ce dont l'affichage a besoin.
 */
export interface PublicConfig {
  branding: {
    name: string;
    logoUrl?: string;
    locale: "fr" | "en";
    dateFormat: string;
    colors: Record<"primary" | "accent" | "passed" | "failed" | "flaky" | "skipped", string>;
  };
  environments: { id: string; label: string }[];
  projects: {
    slug: string;
    label: string;
    description?: string;
    repo?: string;
    url?: string;
    environments: string[];
    defaultEnvironment?: string;
  }[];
  features: QaHubConfig["features"];
  thresholds: {
    passRate: { ok: number; warning: number };
    coverage: { ok: number; warning: number };
    flakinessWindowDays: number;
    trendRuns: number;
  };
}

/** `#abc` → `#aabbcc` : les composants ajoutent un canal alpha en suffixe (`${couleur}15`). */
export function expandHex(color: string): string {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
  return (short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : color).toLowerCase();
}

export function toPublicConfig(config: QaHubConfig): PublicConfig {
  const { branding } = config;
  const colors = Object.fromEntries(
    Object.entries(branding.colors).map(([k, v]) => [k, expandHex(v)]),
  ) as PublicConfig["branding"]["colors"];
  return {
    branding: {
      name: branding.name,
      ...(branding.logoUrl ? { logoUrl: branding.logoUrl } : {}),
      locale: branding.locale,
      dateFormat: branding.dateFormat,
      colors,
    },
    environments: config.environments.map(({ id, label }) => ({ id, label })),
    projects: config.projects
      .filter((p) => !p.archived)
      .map((p) => ({
        slug: p.slug,
        label: p.label,
        ...(p.description ? { description: p.description } : {}),
        ...(p.repo ? { repo: p.repo } : {}),
        ...(p.url ? { url: p.url } : {}),
        environments: p.environments,
        ...(p.defaultEnvironment ? { defaultEnvironment: p.defaultEnvironment } : {}),
      })),
    features: { ...config.features },
    thresholds: {
      passRate: { ...config.thresholds.passRate },
      coverage: { ...config.thresholds.coverage },
      flakinessWindowDays: config.thresholds.flakinessWindowDays,
      trendRuns: config.thresholds.trendRuns,
    },
  };
}

/** Variables CSS du thème, injectées par la mise en page. */
export function brandingCss(config: PublicConfig): string {
  const vars = Object.entries(config.branding.colors)
    .map(([k, v]) => `--qa-${k}:${v};`)
    .join("");
  return `:root{${vars}}`;
}
