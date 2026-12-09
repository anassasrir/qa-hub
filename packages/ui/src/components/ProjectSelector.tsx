"use client";

import React from "react";
import { RotateCcw } from "lucide-react";
import { useQaHubConfig } from "../client/QaHubProvider";

export interface ProjectSelectorProps {
  selectedProject: string;
  onProjectChange: (projectId: string) => void;
  className?: string;
  exclude?: string[];
}

/** Choix du projet parmi ceux de la configuration ; « all » regroupe tous les projets. */
export default function ProjectSelector({
  selectedProject,
  onProjectChange,
  className = "",
  exclude = [],
}: ProjectSelectorProps) {
  const { projects, branding } = useQaHubConfig();
  const options = [
    { id: "all", label: branding.locale === "en" ? "All projects" : "Tous les projets" },
    ...projects.map((p) => ({ id: p.slug, label: p.label })),
  ].filter((p) => !exclude.includes(p.id));

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="flex gap-1.5 p-1 bg-slate-100 rounded-xl">
        {options.map((p) => (
          <button
            key={p.id}
            id={`project-btn-${p.id}`}
            onClick={() => onProjectChange(p.id)}
            aria-pressed={selectedProject === p.id}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all ${
              selectedProject === p.id
                ? "bg-white text-(--qa-primary) shadow-sm"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <button
        onClick={() => onProjectChange("all")}
        disabled={selectedProject === "all"}
        title="Réinitialiser le projet"
        className={`p-2 rounded-lg transition-all ${
          selectedProject !== "all"
            ? "text-(--qa-primary) hover:bg-slate-100"
            : "text-slate-300 opacity-50 cursor-not-allowed"
        }`}
      >
        <RotateCcw size={16} />
      </button>
    </div>
  );
}
