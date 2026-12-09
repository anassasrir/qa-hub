"use client";

import React, { useState } from "react";
import { Activity, Bug, Check, CircleSlash, Info, Palette, RefreshCw, TriangleAlert, X } from "lucide-react";
import { NEUTRAL_STEPS, type Theme } from "@anassasrir/qa-hub-core/themes";
import ActivityTrendChart from "../../components/ActivityTrendChart";
import { FailureTypeChart, FeatureHealthChart } from "../../components/AdvancedKPIs";
import { ComparisonSummaryChart } from "../../components/ComparisonSummaryChart";
import DeviceSuccessCards from "../../components/DeviceSuccessCards";
import FailureRadar from "../../components/FailureRadar";
import FlakinessRadar from "../../components/FlakinessRadar";
import TestResultPieChart from "../../components/TestResultPieChart";
import TestSummaryChart from "../../components/TestSummaryChart";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  FilterBar,
  HeaderPill,
  PageHeader,
  PageLayout,
  SearchField,
  SECTION_TITLE,
  SegmentedControl,
  StatusBadge,
  type Tone,
} from "../../components/ui";
import { contrast } from "../../lib/color";
import { TONED_KEYS, themeVars, tones, type TonedKey } from "../../lib/theme-tokens";
import { SAMPLE_HISTORY, SAMPLE_RUN } from "./samples";

/**
 * Page /design : présente les composants partagés (components/ui) tels que les pages les utilisent.
 * Corriger un composant ici le corrige partout.
 */

const COLOR_LABELS: Record<TonedKey, string> = {
  primary: "Primaire",
  accent: "Accent",
  passed: "Succès",
  failed: "Échec",
  flaky: "Instable",
  skipped: "Ignoré",
};

const STATUS_BADGES: { tone: Tone; label: string; icon: React.ReactNode }[] = [
  { tone: "passed", label: "Succès", icon: <Check size={12} /> },
  { tone: "failed", label: "Échec", icon: <X size={12} /> },
  { tone: "flaky", label: "Instable", icon: <TriangleAlert size={12} /> },
  { tone: "skipped", label: "Ignoré", icon: <Info size={12} /> },
];

interface Props {
  /** Thème de l'instance, surcharges comprises. */
  instanceTheme: Theme;
  /** Thèmes prédéfinis, pour comparaison. */
  themes: Theme[];
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className={SECTION_TITLE}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Ratio({ value, min }: { value: number; min: number }) {
  const ok = value >= min;
  return (
    <StatusBadge tone={ok ? "passed" : "failed"}>
      <span className="font-mono">
        {value.toFixed(1)} {ok ? "AA" : "✗"}
      </span>
    </StatusBadge>
  );
}

function ColorCard({ theme, colorKey }: { theme: Theme; colorKey: TonedKey }) {
  const base = theme.colors[colorKey];
  const t = tones(base, theme);
  const swatches = [
    { name: "base", value: base },
    { name: "soft", value: t.soft },
    { name: "border", value: t.border },
    { name: "strong", value: t.strong },
  ];
  return (
    <Card>
      <CardHeader title={COLOR_LABELS[colorKey]} subtitle={`--qa-${colorKey}`} />
      <div className="grid grid-cols-4 gap-2 mb-3">
        {swatches.map((s) => (
          <div key={s.name} className="space-y-1">
            <div className="h-10 rounded-lg border border-slate-200" style={{ backgroundColor: s.value }} />
            <p className="text-[10px] font-bold text-slate-600">{s.name}</p>
            <p className="text-[10px] font-mono text-slate-500">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
        <span className="px-2 py-1 rounded-md font-bold" style={{ backgroundColor: base, color: t.on }}>
          Aa
        </span>
        <Ratio value={contrast(t.on, base)} min={3} />
        <span className="px-2 py-1 rounded-md font-bold" style={{ backgroundColor: t.soft, color: t.strong }}>
          Aa
        </span>
        <Ratio value={contrast(t.strong, t.soft)} min={4.5} />
      </div>
    </Card>
  );
}

export default function DesignClient({ instanceTheme, themes }: Props) {
  const options = [{ id: "instance", label: `Instance (${instanceTheme.label})`, theme: instanceTheme }].concat(
    themes.map((t) => ({ id: t.id, label: t.label, theme: t })),
  );
  const [selected, setSelected] = useState("instance");
  const theme = options.find((o) => o.id === selected)?.theme ?? instanceTheme;
  const [project, setProject] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [search, setSearch] = useState("");

  return (
    <div
      data-testid="design-preview"
      data-theme={theme.id}
      className="min-h-full bg-(--qa-bg) text-slate-900"
      style={{ ...(themeVars(theme) as React.CSSProperties), colorScheme: theme.mode }}
    >
      {/* Page interne : pas d'indexation. React place la balise dans <head>. */}
      <meta name="robots" content="noindex, nofollow" />
      <PageLayout className="space-y-12">
        <PageHeader
          icon={Palette}
          title="Design system"
          selector={
            <SegmentedControl
              label="Thème"
              options={options.map(({ id, label }) => ({ id, label }))}
              value={selected}
              onChange={setSelected}
            />
          }
        />

        <Section id="design-couleurs" title="Couleurs de marque et de statut">
          <p className="text-xs text-slate-600">
            Chaque couleur se décline en fond teinté (<code>-soft</code>), bordure (<code>-border</code>) et texte
            (<code>-strong</code>, calculé pour atteindre AA). Les rapports indiquent le contraste du texte sur la couleur
            pleine (3 requis pour un badge ou une icône) et du texte <code>-strong</code> sur le fond teinté (4,5 requis).
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TONED_KEYS.map((key) => (
              <ColorCard key={key} theme={theme} colorKey={key} />
            ))}
          </div>
        </Section>

        <Section id="design-neutres" title="Neutres et surfaces">
          <Card>
            <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-13 gap-2">
              {[
                { name: "fond", value: theme.background },
                { name: "surface", value: theme.surface },
                ...NEUTRAL_STEPS.map((step) => ({ name: String(step), value: theme.neutral[step] })),
              ].map((s) => (
                <div key={s.name} className="space-y-1">
                  <div className="h-10 rounded-lg border border-slate-200" style={{ backgroundColor: s.value }} />
                  <p className="text-[10px] font-bold text-slate-600">{s.name}</p>
                  <p className="text-[10px] font-mono text-slate-500">{s.value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 mt-4 text-[11px] text-slate-600">
              {([900, 700, 600, 500] as const).map((step) => (
                <span key={step} className="flex items-center gap-1.5">
                  <span style={{ color: theme.neutral[step] }} className="font-bold">
                    slate-{step}
                  </span>
                  <Ratio value={contrast(theme.neutral[step], theme.surface)} min={4.5} />
                </span>
              ))}
            </div>
          </Card>
        </Section>

        <Section id="design-typographie" title="Typographie">
          <Card className="space-y-3">
            <p className="text-3xl font-bold tracking-tight text-slate-900">Titre de page · PageHeader</p>
            <p className={SECTION_TITLE}>Titre de section · SECTION_TITLE</p>
            <p className="text-sm font-bold text-slate-900">Titre de carte · CardHeader</p>
            <p className="text-sm text-slate-700">Texte courant · sm, pour les descriptions et les listes.</p>
            <p className="text-xs text-slate-500">Texte secondaire · xs, sous-titres de carte, dates et métadonnées.</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Libellé de champ · SECTION_LABEL</p>
            <p className="font-mono text-xs text-slate-700">Code · mono : e2e/panier.spec.ts:42:7</p>
          </Card>
        </Section>

        <Section id="design-composants" title="Composants et états">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Badges de statut" subtitle="StatusBadge (teinté, puis plein avec solid)" />
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {STATUS_BADGES.map((b) => (
                    <StatusBadge key={b.tone} tone={b.tone} icon={b.icon}>
                      {b.label}
                    </StatusBadge>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {STATUS_BADGES.map((b) => (
                    <StatusBadge key={b.tone} tone={b.tone} icon={b.icon} solid>
                      {b.label}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader title="Boutons" subtitle="Button : primary, secondary, ghost" />
              <div className="grid grid-cols-3 gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Normal</span>
                <span>Avec icône</span>
                <span>Désactivé</span>
                {(["primary", "secondary", "ghost"] as const).map((variant) => (
                  <React.Fragment key={variant}>
                    <Button variant={variant}>{variant}</Button>
                    <Button variant={variant}>
                      <RefreshCw size={14} />
                      {variant}
                    </Button>
                    <Button variant={variant} disabled>
                      {variant}
                    </Button>
                  </React.Fragment>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-3">Survolez les boutons pour voir leur état de survol.</p>
            </Card>

            <Card>
              <CardHeader title="Barre de filtres" subtitle="FilterBar, SearchField, SegmentedControl" />
              <FilterBar>
                <div className="flex flex-col lg:flex-row items-center gap-3">
                  <SearchField placeholder="Rechercher un scénario..." value={search} onChange={setSearch} />
                  <SegmentedControl
                    label="Environnement"
                    options={[
                      { id: "all", label: "Tous" },
                      { id: "staging", label: "Recette" },
                      { id: "production", label: "Production" },
                    ]}
                    value={environment}
                    onChange={setEnvironment}
                  />
                </div>
              </FilterBar>
              <div className="mt-3">
                <SearchField placeholder="Champ désactivé" value="" onChange={() => {}} disabled />
              </div>
            </Card>

            <Card>
              <CardHeader title="En-tête de page" subtitle="PageHeader : titre, sélecteur de projet, actions" />
              <div className="rounded-xl border border-dashed border-slate-300 p-4 bg-(--qa-bg) overflow-hidden">
                <PageHeader
                  icon={Activity}
                  title="Exemple"
                  project={{ selected: project, onChange: setProject }}
                  actions={<HeaderPill>16 scénarios • 35s</HeaderPill>}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-3">
                Même hauteur et même colonne de titre sur toutes les pages : rien ne se déplace en changeant de page.
              </p>
            </Card>

            <Card>
              <CardHeader icon={Bug} tone="failed" title="En-tête de carte" subtitle="CardHeader, avec une icône et une tonalité" />
              <div className="flex flex-wrap gap-4">
                {(["primary", "passed", "failed", "flaky", "skipped"] as const).map((tone) => (
                  <CardHeader key={tone} icon={Activity} tone={tone} title={tone} className="mb-0" />
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader title="État vide" subtitle="EmptyState" />
              <EmptyState icon={CircleSlash} title="Aucune donnée disponible">
                Un message court explique comment remplir la page.
              </EmptyState>
            </Card>
          </div>
        </Section>

        <Section id="design-graphiques" title="Graphiques et indicateurs (données d'exemple)">
          <div className="grid gap-4 lg:grid-cols-3">
            <TestResultPieChart stats={SAMPLE_RUN.stats} title="Résultats du run" />
            <div className="lg:col-span-2 h-80">
              <ActivityTrendChart history={SAMPLE_HISTORY} />
            </div>
            <ComparisonSummaryChart history={SAMPLE_HISTORY} project="demo" />
            <FailureRadar tests={SAMPLE_RUN.tests} runId={SAMPLE_RUN.id} />
            <FlakinessRadar tests={SAMPLE_RUN.tests} runId={SAMPLE_RUN.id} />
            <FeatureHealthChart tests={SAMPLE_RUN.tests} />
            <FailureTypeChart tests={SAMPLE_RUN.tests} />
            <Card>
              <CardHeader title="Succès / échecs" subtitle="TestSummaryChart" />
              <div className="h-48">
                <TestSummaryChart
                  passed={SAMPLE_RUN.stats.expected}
                  failed={SAMPLE_RUN.stats.unexpected}
                  total={SAMPLE_RUN.stats.total}
                />
              </div>
            </Card>
          </div>
          <DeviceSuccessCards tests={SAMPLE_RUN.tests} />
        </Section>
      </PageLayout>
    </div>
  );
}
