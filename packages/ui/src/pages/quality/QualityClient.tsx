"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { Bug, CircleSlash, FileCode, Percent, ShieldCheck, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import { useQaHubConfig } from "../../client/QaHubProvider";
import ProjectSelector from "../../components/ProjectSelector";
import {
  QUALITY_TYPES,
  qualityStatus,
  qualityValue,
  type QualityPoint,
  type QualityStatus,
  type QualityType,
  type QualityView,
} from "../../lib/quality";
import { setStoredProject } from "../../lib/utils";

const LABELS: Record<QualityType, { title: string; icon: typeof Percent; unit: string; higherIsBetter: boolean }> = {
  coverage: { title: "Couverture", icon: Percent, unit: "%", higherIsBetter: true },
  lint: { title: "Lint", icon: FileCode, unit: "erreurs", higherIsBetter: false },
  typecheck: { title: "Typage", icon: Bug, unit: "erreurs", higherIsBetter: false },
  audit: { title: "Dépendances", icon: ShieldAlert, unit: "vulnérabilités", higherIsBetter: false },
};

const STATUS_STYLE: Record<QualityStatus, { label: string; color: string }> = {
  ok: { label: "OK", color: "var(--qa-passed)" },
  warning: { label: "À surveiller", color: "var(--qa-flaky)" },
  failed: { label: "À corriger", color: "var(--qa-failed)" },
  unknown: { label: "Aucune mesure", color: "var(--qa-skipped)" },
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });

function delta(type: QualityType, point: QualityPoint): number | null {
  switch (type) {
    case "coverage":
      return point.deltaCoveragePct;
    case "lint":
    case "typecheck":
      return point.deltaErrors;
    case "audit":
      return point.deltaVulnHigh;
  }
}

function Details({ type, point }: { type: QualityType; point: QualityPoint }) {
  const details = point.details ?? {};
  if (type === "coverage") {
    const rows = ["lines", "statements", "branches", "functions"].filter((k) => typeof details[k] === "number");
    if (!rows.length) return null;
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-500">
        {rows.map((k) => (
          <div key={k} className="flex justify-between">
            <dt className="capitalize">{k}</dt>
            <dd className="font-mono text-slate-700">{Number(details[k]).toFixed(1)} %</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (type === "lint") {
    // Règles les plus fréquentes : { "no-unused-vars": 12, … }, déjà triées par le reporter.
    const raw = details.topRules;
    const topRules =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number")
        : [];
    return (
      <div className="space-y-1 text-xs text-slate-500">
        <p>{point.warnings ?? 0} avertissement(s)</p>
        {topRules.slice(0, 3).map(([rule, count]) => (
          <p key={rule} className="flex justify-between gap-2 font-mono">
            <span className="truncate">{rule}</span>
            <span className="text-slate-700">{count}</span>
          </p>
        ))}
      </div>
    );
  }
  if (type === "audit") {
    const levels = [
      ["Critiques", point.vulnCritical],
      ["Élevées", point.vulnHigh],
      ["Modérées", point.vulnModerate],
      ["Faibles", point.vulnLow],
    ] as const;
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-500">
        {levels.map(([label, n]) => (
          <div key={label} className="flex justify-between">
            <dt>{label}</dt>
            <dd className="font-mono text-slate-700">{n ?? 0}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return null;
}

function QualityCard({ type, points }: { type: QualityType; points: QualityPoint[] }) {
  const { thresholds } = useQaHubConfig();
  const { title, icon: Icon, unit, higherIsBetter } = LABELS[type];
  const latest = points[0];
  const status = qualityStatus(type, latest, thresholds);
  const style = STATUS_STYLE[status];
  const value = latest ? qualityValue(type, latest) : null;
  const change = latest ? delta(type, latest) : null;
  const improved = change !== null && change !== 0 && (change > 0) === higherIsBetter;
  const series = [...points].reverse().map((p) => ({ at: formatDate(p.measuredAt), value: qualityValue(type, p) }));

  return (
    <section
      aria-label={title}
      data-testid={`quality-${type}`}
      className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col gap-4 shadow-sm"
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Icon className="w-4 h-4 text-slate-400" />
          {title}
        </h3>
        <span
          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
          style={{ color: style.color, backgroundColor: `color-mix(in srgb, ${style.color} 12%, transparent)` }}
        >
          {style.label}
        </span>
      </header>

      {latest && value !== null ? (
        <>
          <div className="flex items-end gap-3">
            <p className="text-3xl font-black text-slate-900 font-mono">
              {type === "coverage" ? value.toFixed(1) : value}
              <span className="ml-1 text-xs font-bold text-slate-400">{unit}</span>
            </p>
            {change !== null && change !== 0 && (
              <p
                className="flex items-center gap-1 text-xs font-bold pb-1"
                style={{ color: improved ? "var(--qa-passed)" : "var(--qa-failed)" }}
              >
                {change > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {change > 0 ? "+" : ""}
                {type === "coverage" ? change.toFixed(1) : change}
              </p>
            )}
          </div>
          {series.length > 1 && (
            <div className="h-12" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <YAxis hide domain={["auto", "auto"]} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "none", fontSize: 12 }} />
                  <Line type="monotone" dataKey="value" stroke="var(--qa-primary)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <Details type={type} point={latest} />
          <p className="text-[11px] text-slate-400 mt-auto">
            Mesuré le {formatDate(latest.measuredAt)}
            {latest.branch ? ` sur ${latest.branch}` : ""}
            {latest.commitSha ? ` (${latest.commitSha.slice(0, 7)})` : ""}
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-400">
          Aucune mesure envoyée. Le reporter lit ce rapport s&apos;il est présent dans la CI.
        </p>
      )}
    </section>
  );
}

export default function QualityClient({ views }: { views: QualityView[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedProject = searchParams.get("project") || "all";

  const handleProjectChange = useCallback(
    (projectId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (projectId === "all") params.delete("project");
      else params.set("project", projectId);
      setStoredProject(projectId);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  const withData = views.filter((v) => QUALITY_TYPES.some((t) => v.reports[t].length > 0));

  return (
    <div className="space-y-8 p-6 md:p-10 max-w-[1600px] mx-auto">
      <div className="flex flex-col md:flex-row md:items-center gap-6 border-b border-gray-100 pb-6">
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3 md:w-[380px] shrink-0">
          <ShieldCheck className="text-(--qa-primary) w-6 h-6" />
          Qualité du code
        </h1>
        <ProjectSelector selectedProject={selectedProject} onProjectChange={handleProjectChange} />
      </div>

      {withData.length === 0 ? (
        <div className="bg-slate-50/50 p-20 rounded-[40px] border border-slate-200 border-dashed flex flex-col items-center justify-center text-center min-h-[300px]">
          <CircleSlash size={48} className="text-slate-200 mb-4" />
          <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Aucune mesure de qualité</p>
          <p className="text-xs text-slate-400 mt-2 max-w-md">
            Couverture, lint, typage et audit apparaissent ici dès que le reporter les envoie depuis la CI.
          </p>
        </div>
      ) : (
        withData.map((view) => (
          <section key={view.project.slug} className="space-y-4">
            <h2 className="text-lg font-bold text-slate-800">{view.project.label}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
              {QUALITY_TYPES.map((type) => (
                <QualityCard key={type} type={type} points={view.reports[type]} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
