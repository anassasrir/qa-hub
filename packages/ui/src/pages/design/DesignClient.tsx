"use client";

import React, { useState } from "react";
import { Check, Info, Search, TriangleAlert, X } from "lucide-react";
import { NEUTRAL_STEPS, type Theme } from "@anassasrir/qa-hub-core/themes";
import ActivityTrendChart from "../../components/ActivityTrendChart";
import { FailureTypeChart, FeatureHealthChart } from "../../components/AdvancedKPIs";
import { ComparisonSummaryChart } from "../../components/ComparisonSummaryChart";
import DeviceSuccessCards from "../../components/DeviceSuccessCards";
import FailureRadar from "../../components/FailureRadar";
import FlakinessRadar from "../../components/FlakinessRadar";
import ProjectSelector from "../../components/ProjectSelector";
import TestResultPieChart from "../../components/TestResultPieChart";
import TestSummaryChart from "../../components/TestSummaryChart";
import { contrast } from "../../lib/color";
import { TONED_KEYS, themeVars, tones, type TonedKey } from "../../lib/theme-tokens";
import { SAMPLE_HISTORY, SAMPLE_RUN } from "./samples";

const COLOR_LABELS: Record<TonedKey, string> = {
  primary: "Primaire",
  accent: "Accent",
  passed: "Succès",
  failed: "Échec",
  flaky: "Instable",
  skipped: "Ignoré",
};

const STATUS_BADGES: { key: TonedKey; label: string; icon: React.ReactNode }[] = [
  { key: "passed", label: "Succès", icon: <Check size={12} /> },
  { key: "failed", label: "Échec", icon: <X size={12} /> },
  { key: "flaky", label: "Instable", icon: <TriangleAlert size={12} /> },
  { key: "skipped", label: "Ignoré", icon: <Info size={12} /> },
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
      <h2 id={id} className="text-xs font-black uppercase tracking-widest text-slate-500">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white border border-slate-200 rounded-2xl p-5 shadow-sm ${className}`}>
      {title && <h3 className="text-sm font-bold text-slate-900 mb-4">{title}</h3>}
      {children}
    </div>
  );
}

function Ratio({ value, min }: { value: number; min: number }) {
  const ok = value >= min;
  return (
    <span
      className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-md border ${
        ok
          ? "bg-(--qa-passed-soft) text-(--qa-passed-strong) border-(--qa-passed-border)"
          : "bg-(--qa-failed-soft) text-(--qa-failed-strong) border-(--qa-failed-border)"
      }`}
    >
      {value.toFixed(1)} {ok ? "AA" : "✗"}
    </span>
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
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-900">{COLOR_LABELS[colorKey]}</h3>
        <code className="text-[10px] text-slate-500">--qa-{colorKey}</code>
      </div>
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
  const options = [{ key: "instance", label: `Instance (${instanceTheme.label})`, theme: instanceTheme }].concat(
    themes.map((t) => ({ key: t.id, label: t.label, theme: t })),
  );
  const [selected, setSelected] = useState("instance");
  const theme = options.find((o) => o.key === selected)?.theme ?? instanceTheme;
  const [project, setProject] = useState("all");

  return (
    <div
      data-testid="design-preview"
      data-theme={theme.id}
      className="min-h-full bg-(--qa-bg) text-slate-900"
      style={{ ...(themeVars(theme) as React.CSSProperties), colorScheme: theme.mode }}
    >
      {/* Page interne : pas d'indexation. React place la balise dans <head>. */}
      <meta name="robots" content="noindex, nofollow" />
      <div className="max-w-7xl mx-auto p-6 md:p-10 space-y-12">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900">Design system</h1>
            <p className="text-sm text-slate-600 mt-1">
              Couleurs, typographie et composants de l&apos;interface, dans chaque thème.
            </p>
          </div>
          <div role="radiogroup" aria-label="Thème" className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={selected === o.key}
                onClick={() => setSelected(o.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  selected === o.key
                    ? "bg-(--qa-primary) text-(--qa-on-primary) border-(--qa-primary)"
                    : "bg-white text-slate-600 border-slate-200 hover:border-(--qa-primary-border)"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </header>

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
            <p className="text-3xl font-black tracking-tight text-slate-900">Titre de page · 3xl black</p>
            <p className="text-lg font-bold text-slate-900">Titre de carte · lg bold</p>
            <p className="text-sm text-slate-700">Texte courant · sm, pour les descriptions et les listes.</p>
            <p className="text-xs text-slate-500">Texte secondaire · xs, pour les dates et métadonnées.</p>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Libellé · 10px majuscules</p>
            <p className="font-mono text-xs text-slate-700">Code · mono : e2e/panier.spec.ts:42:7</p>
          </Card>
        </Section>

        <Section id="design-composants" title="Composants et états">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Badges de statut">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {STATUS_BADGES.map((b) => (
                    <span
                      key={b.key}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border"
                      style={{
                        backgroundColor: `var(--qa-${b.key}-soft)`,
                        color: `var(--qa-${b.key}-strong)`,
                        borderColor: `var(--qa-${b.key}-border)`,
                      }}
                    >
                      {b.icon}
                      {b.label}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {STATUS_BADGES.map((b) => (
                    <span
                      key={b.key}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold"
                      style={{ backgroundColor: `var(--qa-${b.key})`, color: `var(--qa-on-${b.key})` }}
                    >
                      {b.icon}
                      {b.label}
                    </span>
                  ))}
                </div>
              </div>
            </Card>

            <Card title="Boutons">
              <div className="grid grid-cols-3 gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Normal</span>
                <span>Survol</span>
                <span>Désactivé</span>
                <button type="button" className="px-4 py-2 rounded-xl text-xs font-bold bg-(--qa-primary) text-(--qa-on-primary)">
                  Primaire
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-(--qa-primary) text-(--qa-on-primary) brightness-110 shadow-md"
                >
                  Primaire
                </button>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-(--qa-primary) text-(--qa-on-primary) opacity-40 cursor-not-allowed"
                >
                  Primaire
                </button>
                <button type="button" className="px-4 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200">
                  Secondaire
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-900 border border-(--qa-primary-border)"
                >
                  Secondaire
                </button>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 opacity-40 cursor-not-allowed"
                >
                  Secondaire
                </button>
              </div>
            </Card>

            <Card title="Champs">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Normal
                  <span className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white">
                    <Search size={14} className="text-slate-400" />
                    <input className="bg-transparent text-xs text-slate-900 outline-none w-full normal-case" placeholder="Rechercher…" />
                  </span>
                </label>
                <label className="space-y-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Focus
                  <span className="flex items-center gap-2 px-3 py-2 rounded-xl border border-(--qa-primary) ring-2 ring-(--qa-primary-soft) bg-white">
                    <Search size={14} className="text-(--qa-primary)" />
                    <input className="bg-transparent text-xs text-slate-900 outline-none w-full normal-case" defaultValue="panier" />
                  </span>
                </label>
                <label className="space-y-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Désactivé
                  <span className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 opacity-60">
                    <input disabled className="bg-transparent text-xs text-slate-500 outline-none w-full normal-case" placeholder="Indisponible" />
                  </span>
                </label>
              </div>
            </Card>

            <Card title="Sélecteur de projet">
              <ProjectSelector selectedProject={project} onProjectChange={setProject} />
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
            <Card title="Succès / échecs">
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
      </div>
    </div>
  );
}
