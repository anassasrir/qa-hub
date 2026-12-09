"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Activity,
  LayoutDashboard,
  FileText,
  Beaker,
  History,
  BookOpen,
  ChevronDown,
  Menu,
  X,
  ShieldCheck,
  GitCompare,
  Eye,
  Bug,
  type LucideIcon,
} from "lucide-react";
import { useQaHubConfig } from "../client/QaHubProvider";
import type { PublicConfig } from "../public-config";

type Feature = keyof PublicConfig["features"];

export interface NavLink {
  name: string;
  href: string;
  icon: LucideIcon;
  feature: Feature;
  /** Une ligne d'explication, affichée dans les menus groupés. */
  description?: string;
}

export interface NavGroup {
  name: string;
  icon: LucideIcon;
  items: NavLink[];
}

export type NavEntry = NavLink | NavGroup;

const isGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

export const NAVIGATION: NavEntry[] = [
  { name: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, feature: "dashboard" },
  {
    name: "Runs & historique",
    icon: Activity,
    items: [
      {
        name: "Historique",
        href: "/history",
        icon: History,
        feature: "history",
        description: "Tous les runs et leur tendance",
      },
      {
        name: "Comparaison des runs",
        href: "/compare",
        icon: GitCompare,
        feature: "compare",
        description: "Régressions et corrections entre deux runs",
      },
      {
        name: "Dernier run",
        href: "/details",
        icon: FileText,
        feature: "details",
        description: "Rapport détaillé, test par test",
      },
    ],
  },
  { name: "Tests Visuels", href: "/visual", icon: Eye, feature: "visual" },
  { name: "Plan de test", href: "/testplan", icon: BookOpen, feature: "testplan" },
  { name: "Bugs", href: "/bugs", icon: Bug, feature: "bugs" },
  { name: "Qualité du code", href: "/quality", icon: ShieldCheck, feature: "quality" },
];

const TOP_LINK = "flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold tracking-wider transition-all duration-200 whitespace-nowrap group";
const TOP_ACTIVE = "bg-(--qa-primary) text-white shadow-md";
const TOP_IDLE = "text-slate-400 hover:text-white hover:bg-slate-800/80";

/** Menu groupé : un bouton qui déroule des liens décrits (motif « disclosure »). */
function NavMenu({
  group,
  items,
  isActive,
  hrefFor,
}: {
  group: NavGroup;
  items: NavLink[];
  isActive: (href: string) => boolean;
  hrefFor: (href: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const active = items.some((i) => isActive(i.href));
  const Icon = group.icon;
  const menuId = `nav-menu-${group.name.replace(/\W+/g, "-").toLowerCase()}`;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className={`${TOP_LINK} ${active ? TOP_ACTIVE : open ? "bg-slate-800 text-white" : TOP_IDLE}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-slate-400 group-hover:text-white"}`} />
        <span>{group.name}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul
          id={menuId}
          className="absolute left-0 top-full mt-2 w-80 p-2 rounded-2xl bg-slate-900 border border-slate-700 shadow-xl space-y-1 animate-in fade-in slide-in-from-top-1 duration-150"
        >
          {items.map((item) => {
            const ItemIcon = item.icon;
            const current = isActive(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={hrefFor(item.href)}
                  onClick={() => setOpen(false)}
                  aria-current={current ? "page" : undefined}
                  className={`flex items-center gap-3 p-2.5 rounded-xl transition-colors group/item ${
                    current ? "bg-slate-800" : "hover:bg-slate-800/70"
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      current
                        ? "bg-(--qa-primary) border-(--qa-primary) text-white"
                        : "bg-slate-800 border-slate-700 text-slate-300 group-hover/item:text-white"
                    }`}
                  >
                    <ItemIcon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{item.name}</span>
                    {item.description && <span className="block text-xs text-slate-400 truncate">{item.description}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function Sidebar({ hidden = [] }: { hidden?: Feature[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentProject = searchParams.get("project");
  const { branding, features } = useQaHubConfig();
  const visible = (item: NavLink) => features[item.feature] && !hidden.includes(item.feature);
  // Un groupe garde ses pages visibles ; réduit à une seule page, il devient un lien simple.
  const navigation = NAVIGATION.flatMap((entry): NavEntry[] => {
    if (!isGroup(entry)) return visible(entry) ? [entry] : [];
    const items = entry.items.filter(visible);
    if (items.length === 0) return [];
    return items.length === 1 ? items : [{ ...entry, items }];
  });

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const hrefFor = (baseHref: string) =>
    currentProject && currentProject !== "all" ? `${baseHref}?project=${currentProject}` : baseHref;
  const isActive = (href: string) => pathname === href || pathname.startsWith(href);

  return (
    <header className="qa-fixed-neutrals sticky top-0 z-50 w-full bg-slate-900 border-b border-slate-800 text-slate-300 shadow-md">
      <div className="max-w-[1750px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link
          href={hrefFor("/dashboard")}
          className="flex items-center gap-3 shrink-0 group transition-transform active:scale-95"
        >
          {branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo d'instance, URL libre
            <img src={branding.logoUrl} alt="" className="w-9 h-9 rounded-xl object-contain" />
          ) : (
            <div className="w-9 h-9 bg-(--qa-primary) rounded-xl flex items-center justify-center shadow-md">
              <Beaker className="w-5 h-5 text-white" />
            </div>
          )}
          <span className="text-lg font-bold text-white tracking-tight whitespace-nowrap">{branding.name}</span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1 xl:gap-1.5 py-1">
          {navigation.map((entry) => {
            if (isGroup(entry)) {
              return <NavMenu key={entry.name} group={entry} items={entry.items} isActive={isActive} hrefFor={hrefFor} />;
            }
            const active = isActive(entry.href);
            const Icon = entry.icon;
            return (
              <Link
                key={entry.href}
                href={hrefFor(entry.href)}
                aria-current={active ? "page" : undefined}
                className={`${TOP_LINK} ${active ? TOP_ACTIVE : TOP_IDLE}`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-slate-400 group-hover:text-white"}`} />
                <span>{entry.name}</span>
              </Link>
            );
          })}
        </nav>

        <div className="lg:hidden flex items-center">
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            data-testid="mobile-toggle"
            aria-label="Menu principal"
            aria-expanded={isMobileMenuOpen}
            className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors active:scale-95"
          >
            {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {isMobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-800 bg-slate-900/98 backdrop-blur-md px-4 py-4 space-y-1 animate-in fade-in slide-in-from-top-2 duration-200">
          {navigation.map((entry) => {
            const links = isGroup(entry) ? entry.items : [entry];
            return (
              <div key={entry.name} className={isGroup(entry) ? "pt-2" : ""}>
                {isGroup(entry) && (
                  <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{entry.name}</p>
                )}
                {links.map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={hrefFor(item.href)}
                      onClick={() => setIsMobileMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                        active ? "bg-(--qa-primary) text-white shadow-sm" : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                    >
                      <Icon className="w-5 h-5 shrink-0" />
                      <span>{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
}
