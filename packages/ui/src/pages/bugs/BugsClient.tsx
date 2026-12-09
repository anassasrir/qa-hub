"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { Bug, CircleSlash, ExternalLink, Link2, Timer } from "lucide-react";
import ProjectSelector from "../../components/ProjectSelector";
import type { BugIssue, BugsView } from "../../lib/bugs";
import { setStoredProject } from "../../lib/utils";

const STATUS: Record<BugIssue["statusCategory"], { label: string; color: string }> = {
  todo: { label: "À faire", color: "var(--qa-failed)" },
  in_progress: { label: "En cours", color: "var(--qa-flaky)" },
  done: { label: "Résolu", color: "var(--qa-passed)" },
};

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

/** MTTR lisible : heures sous deux jours, jours au-delà. */
export function formatMttr(hours: number | null): string {
  if (hours === null) return "—";
  return hours < 48 ? `${Math.round(hours)} h` : `${(hours / 24).toFixed(1)} j`;
}

function Metric({ label, value, icon: Icon }: { label: string; value: string | number; icon: typeof Bug }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex items-center gap-4">
      <Icon className="w-5 h-5 text-slate-400" />
      <div>
        <p className="text-2xl font-black text-slate-900 font-mono">{value}</p>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      </div>
    </div>
  );
}

function IssueRow({ issue }: { issue: BugIssue }) {
  const status = STATUS[issue.statusCategory];
  return (
    <li className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
      <div className="flex items-start justify-between gap-4">
        <a
          href={issue.url}
          target="_blank"
          rel="noreferrer noopener"
          className="font-bold text-slate-900 hover:text-(--qa-primary) flex items-center gap-2"
        >
          <span className="font-mono text-slate-400">#{issue.externalId}</span>
          <span>{issue.title ?? "Ticket non synchronisé"}</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
        </a>
        <span
          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0"
          style={{ color: status.color, backgroundColor: `color-mix(in srgb, ${status.color} 12%, transparent)` }}
        >
          {status.label}
        </span>
      </div>
      <p className="text-xs text-slate-400">
        {issue.isBug ? "Bug" : "Ticket"}
        {issue.priority ? ` · priorité ${issue.priority}` : ""}
        {issue.createdAt ? ` · ouvert le ${formatDate(issue.createdAt)}` : ""}
        {issue.resolvedAt ? ` · résolu le ${formatDate(issue.resolvedAt)}` : ""}
      </p>
      {issue.tests.length > 0 && (
        <ul className="text-xs text-slate-600 space-y-1">
          {issue.tests.map((t) => (
            <li key={`${t.file}\u0000${t.title}`} className="flex items-center gap-2">
              <Link2 className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">{t.title}</span>
              <span className="font-mono text-slate-400 truncate">{t.file}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function BugsClient({ views }: { views: BugsView[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedProject = searchParams.get("project") || "all";
  const [showResolved, setShowResolved] = useState(false);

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

  const visible = views.filter((v) => v.issues.length > 0 || v.metrics);

  return (
    <div className="space-y-8 p-6 md:p-10 max-w-[1600px] mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-gray-100 pb-6">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3 md:w-[380px] shrink-0">
            <Bug className="text-(--qa-primary) w-6 h-6" />
            Bugs
          </h1>
          <ProjectSelector selectedProject={selectedProject} onProjectChange={handleProjectChange} />
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
          Afficher les tickets résolus
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="bg-slate-50/50 p-20 rounded-[40px] border border-slate-200 border-dashed flex flex-col items-center justify-center text-center min-h-[300px]">
          <CircleSlash size={48} className="text-slate-200 mb-4" />
          <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Aucun ticket</p>
          <p className="text-xs text-slate-400 mt-2 max-w-md">
            Les tickets apparaissent quand un test porte un tag comme @bug:123, ou quand le tracker est synchronisé.
          </p>
        </div>
      ) : (
        visible.map((view) => {
          const issues = showResolved ? view.issues : view.issues.filter((i) => i.statusCategory !== "done");
          return (
            <section key={view.project.slug} className="space-y-4" aria-label={view.project.label}>
              <h2 className="text-lg font-bold text-slate-800">{view.project.label}</h2>
              {view.metrics ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Metric label="Bugs ouverts" value={view.metrics.open} icon={Bug} />
                  <Metric label={`Résolus (${view.metrics.windowDays} j)`} value={view.metrics.resolved} icon={Bug} />
                  <Metric label="Temps moyen de résolution" value={formatMttr(view.metrics.mttrHours)} icon={Timer} />
                </div>
              ) : (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                  Le tracker {view.trackerType} n&apos;est pas lu par qa-hub : seuls les liens issus des tags sont
                  affichés, sans statut à jour ni indicateurs.
                </p>
              )}
              {issues.length > 0 ? (
                <ul className="space-y-3">
                  {issues.map((issue) => (
                    <IssueRow key={issue.id} issue={issue} />
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">Aucun ticket ouvert.</p>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
