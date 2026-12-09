"use client";

/**
 * Composants d'interface partagés (règle UI-04 : un seul style par composant). Toutes les pages les
 * utilisent et la page /design les présente : un changement ici s'applique partout.
 */
import React from "react";
import { Search, type LucideIcon } from "lucide-react";
import ProjectSelector from "./ProjectSelector";

/**
 * Échelle typographique unique (règle UI-04). Toute l'interface s'y tient : petits textes en
 * semi-gras, titres et chiffres en gras, une seule taille pour les libellés et badges.
 */
export const TYPE = {
  /** Titre de page (en-tête). */
  pageTitle: "text-2xl font-bold tracking-tight text-slate-900",
  /** Titre de section, au-dessus d'un groupe de cartes. */
  sectionTitle: "text-base font-bold text-slate-900",
  /** Titre de carte. */
  cardTitle: "text-sm font-bold text-slate-900 leading-tight",
  /** Texte courant. */
  body: "text-sm text-slate-700",
  /** Texte secondaire : sous-titres, dates, métadonnées. */
  caption: "text-xs text-slate-500",
  /** Libellé en petites capitales : champs, colonnes, badges. */
  label: "text-[11px] font-semibold uppercase tracking-wider text-slate-500",
  /** Chiffre clé d'une carte. */
  value: "text-2xl font-bold tabular-nums text-slate-900",
  /** Commandes : boutons, commutateurs, champs. */
  control: "text-sm font-semibold",
  /** Code, chemins de fichiers, identifiants. */
  code: "font-mono text-xs text-slate-700",
} as const;

/** Conteneur de page : même largeur et mêmes marges partout. */
export function PageLayout({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`space-y-6 p-6 md:p-10 max-w-[1600px] mx-auto text-slate-900 ${className}`}>{children}</div>;
}

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  /** Sélecteur de projet, au même endroit sur toutes les pages. */
  project?: { selected: string; onChange: (slug: string) => void };
  /** À la place du sélecteur de projet, pour une page sans projet (ex. choix d'option). */
  selector?: React.ReactNode;
  /** Éléments alignés à droite (environnements, compteurs, options). */
  actions?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

/**
 * En-tête de page, collant : titre dans une colonne de largeur fixe, sélecteur de projet, actions à
 * droite. La hauteur est fixe : changer de page ne déplace ni le titre, ni les filtres, ni le contenu.
 */
export function PageHeader({ icon: Icon, title, project, selector, actions, ref }: PageHeaderProps) {
  return (
    <div
      ref={ref}
      data-testid="page-header"
      className="sticky top-0 z-40 shrink-0 -mx-2 px-2 pb-4 md:pb-0 bg-(--qa-bg)/80 backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-4 md:h-16 md:pt-0"
    >
      <div className="flex flex-col md:flex-row md:items-center gap-6 min-w-0">
        <div className="md:w-[380px] shrink-0">
          <h1 className={`${TYPE.pageTitle} flex items-center gap-3 whitespace-nowrap`}>
            <Icon className="text-(--qa-primary) w-6 h-6 shrink-0" />
            {title}
          </h1>
        </div>
        {(project || selector) && (
          <>
            {project ? (
              <ProjectSelector selectedProject={project.selected} onProjectChange={project.onChange} />
            ) : (
              selector
            )}
          </>
        )}
      </div>
      {actions && <div className="flex items-center gap-3 shrink-0">{actions}</div>}
    </div>
  );
}

/** Carte : surface, bordure, arrondi et ombre uniques. */
export function Card({
  children,
  className = "",
  padded = true,
  ...rest
}: { children: React.ReactNode; className?: string; padded?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`bg-white border border-slate-200 rounded-2xl shadow-sm ${padded ? "p-5" : ""} ${className}`}>
      {children}
    </div>
  );
}

/** Titre de carte : icône facultative dans une pastille, titre, sous-titre. */
export function CardHeader({
  icon: Icon,
  tone = "primary",
  title,
  subtitle,
  action,
  className = "",
}: {
  icon?: LucideIcon;
  tone?: "primary" | "passed" | "failed" | "flaky" | "skipped";
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 mb-4 ${className}`}>
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: `var(--qa-${tone}-soft)`,
              borderColor: `var(--qa-${tone}-border)`,
              color: `var(--qa-${tone}-strong)`,
            }}
          >
            <Icon size={16} />
          </span>
        )}
        <div className="min-w-0">
          <h3 className={CARD_TITLE}>{title}</h3>
          {subtitle && <p className={`${TYPE.caption} truncate`}>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Style des titres de carte, pour les rares cartes qui composent leur propre en-tête. */
export const CARD_TITLE = `${TYPE.cardTitle} truncate`;

/** Libellé de section (au-dessus d'un groupe de cartes ou d'un champ). */
export const SECTION_LABEL = TYPE.label;

export type Tone = "passed" | "failed" | "flaky" | "skipped" | "primary";

/** Badge de statut : fond teinté, texte lisible (AA), bordure ; `solid` pour la couleur pleine. */
export function StatusBadge({
  tone,
  children,
  icon,
  solid = false,
}: {
  tone: Tone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  solid?: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
      style={
        solid
          ? { backgroundColor: `var(--qa-${tone})`, color: `var(--qa-on-${tone})`, borderColor: "transparent" }
          : {
              backgroundColor: `var(--qa-${tone}-soft)`,
              color: `var(--qa-${tone}-strong)`,
              borderColor: `var(--qa-${tone}-border)`,
            }
      }
    >
      {icon}
      {children}
    </span>
  );
}

const BUTTON_VARIANTS = {
  primary: "bg-(--qa-primary) text-(--qa-on-primary) border-(--qa-primary) hover:brightness-110 shadow-sm",
  secondary: "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-(--qa-primary-border)",
  ghost: "bg-transparent text-slate-600 border-transparent hover:bg-slate-100 hover:text-slate-900",
} as const;

/** Bouton : trois variantes, un seul gabarit. */
export function Button({
  variant = "secondary",
  className = "",
  ...rest
}: { variant?: keyof typeof BUTTON_VARIANTS } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl ${TYPE.control} border transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100 ${BUTTON_VARIANTS[variant]} ${className}`}
    />
  );
}

/** Commutateur à segments (environnements, vues) : même style que le sélecteur de projet. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5 p-1 bg-slate-100 rounded-xl">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`px-3.5 py-1.5 rounded-lg ${TYPE.control} transition-all ${
            value === o.id ? "bg-white text-(--qa-primary-strong) shadow-sm" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Compteur discret dans l'en-tête (ex. « 16 scénarios • 35s »). */
export function HeaderPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold tabular-nums whitespace-nowrap">
      {children}
    </span>
  );
}

/** Champ de recherche des barres de filtres. */
export function SearchField({
  value,
  onChange,
  placeholder,
  className = "",
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <div className={`relative flex-1 w-full min-w-[240px] ${className}`}>
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 placeholder-slate-400 focus:bg-white focus:border-(--qa-primary) focus:ring-2 focus:ring-(--qa-primary-soft) outline-none transition-all disabled:opacity-60 disabled:cursor-not-allowed"
      />
    </div>
  );
}

/** Titre de section dans une page (au-dessus d'un groupe de cartes). */
export const SECTION_TITLE = TYPE.sectionTitle;

/** Barre de filtres, juste sous l'en-tête. */
export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <Card padded={false} className="p-4 sm:p-5">
      {children}
    </Card>
  );
}

/** État vide : icône, message, explication. */
export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="bg-slate-50/50 p-16 rounded-2xl border border-slate-200 border-dashed flex flex-col items-center justify-center text-center min-h-[300px]">
      <Icon size={40} className="text-slate-300 mb-4" />
      <p className={TYPE.cardTitle}>{title}</p>
      {children && <div className={`${TYPE.caption} mt-2 max-w-md leading-relaxed`}>{children}</div>}
    </div>
  );
}
