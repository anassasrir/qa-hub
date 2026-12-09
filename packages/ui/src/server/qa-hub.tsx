import React, { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { QaHubConfig } from "@anassasrir/qa-hub-core/config";
import { createRepositories, type QaHubDb, type QaHubRepositories } from "@anassasrir/qa-hub-core/db";
import { createIngestHandlers, type AttachmentStore } from "@anassasrir/qa-hub-core/ingest";
import { createTrackerSyncHandler } from "@anassasrir/qa-hub-core/trackers";
import { QaHubProvider } from "../client/QaHubProvider";
import Sidebar from "../components/Sidebar";
import BugsClient from "../pages/bugs/BugsClient";
import CompareClient from "../pages/compare/CompareClient";
import DashboardClient from "../pages/dashboard/DashboardClient";
import DetailsClient from "../pages/details/DetailsClient";
import GeneratorClient from "../pages/generator/GeneratorClient";
import DesignClient from "../pages/design/DesignClient";
import { THEME_IDS, THEMES } from "@anassasrir/qa-hub-core/themes";
import HistoryClient from "../pages/history/HistoryClient";
import QualityClient from "../pages/quality/QualityClient";
import TestPlanClient from "../pages/testplan/TestPlanClient";
import { brandingCss, toPublicConfig, type PublicConfig } from "../public-config";
import { createDataLoaders } from "./data";
import { generateGherkin } from "./generate-gherkin";
import { themeChoiceCss } from "../lib/theme-tokens";
import { themeInitScript } from "../lib/theme-preference";

export interface QaHubOptions {
  config: QaHubConfig;
  /**
   * Base de l'instance. Une fonction est appelée au premier accès : le module peut ainsi être
   * importé au build sans base disponible.
   */
  db: QaHubDb | (() => QaHubDb | Promise<QaHubDb>);
  /** Stockage des pièces jointes (Vercel Blob, disque en local…). */
  attachments?: AttachmentStore;
  /** Variables d'environnement (secrets d'ingestion, `CRON_SECRET`, jetons des trackers). */
  env?: Record<string, string | undefined>;
  /** Préfixe des URL si l'instance n'est pas servie à la racine. */
  basePath?: string;
  fetch?: typeof fetch;
}

type SearchParams = Record<string, string | string[] | undefined>;
export interface PageProps {
  searchParams: Promise<SearchParams>;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function Loading({ label }: { label: string }) {
  return (
    <div className="p-20 text-center text-slate-400 font-bold uppercase tracking-wider animate-pulse">{label}</div>
  );
}

/**
 * Assemble une instance qa-hub : mise en page, pages et route handlers à réexporter depuis
 * les fichiers `app/` d'une app Next.
 */
export function createQaHub(options: QaHubOptions) {
  const { config } = options;
  const env = options.env ?? process.env;
  const basePath = options.basePath ?? "";
  const publicConfig: PublicConfig = toPublicConfig(config);

  let ready: Promise<{ db: QaHubDb; repos: QaHubRepositories }> | null = null;
  /** Base et repositories, la table des projets étant alignée sur la configuration. */
  function context() {
    ready ??= (async () => {
      const db = typeof options.db === "function" ? await options.db() : options.db;
      const repos = createRepositories(db);
      await repos.projects.syncFromConfig(config.projects);
      return { db, repos };
    })().catch((error: unknown) => {
      ready = null;
      throw error;
    });
    return ready;
  }

  async function loaders() {
    const { repos } = await context();
    return createDataLoaders({ repos, config, basePath, env });
  }

  const ensureFeature = (feature: keyof QaHubConfig["features"]) => {
    if (!config.features[feature]) notFound();
  };

  function Layout({ children }: { children: React.ReactNode }) {
    return (
      // Le script en tête de <body> pose data-qa-theme avant l'hydratation : attribut volontairement différent.
      <html
        lang={publicConfig.branding.locale}
        className="h-full antialiased [scrollbar-gutter:stable]"
        suppressHydrationWarning
      >
        <body className="min-h-full flex flex-col bg-(--qa-bg) tech-grid font-sans">
          {/* Thème choisi sur /design, posé avant l'affichage du contenu. */}
          <script dangerouslySetInnerHTML={{ __html: themeInitScript(THEME_IDS) }} />
          {/* Couleurs de la marque ; React place la feuille dans <head>. */}
          <style href="qa-hub-branding" precedence="high">
            {brandingCss(publicConfig)}
          </style>
          {publicConfig.features.design && (
            <style href="qa-hub-themes" precedence="high">
              {themeChoiceCss(THEME_IDS.map((id) => THEMES[id]))}
            </style>
          )}
          <QaHubProvider config={publicConfig}>
            <Suspense fallback={<div className="qa-fixed-neutrals h-16 w-full bg-slate-900 border-b border-slate-800" />}>
              <Sidebar />
            </Suspense>
            <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden relative">
              <main className="flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
            </div>
          </QaHubProvider>
        </body>
      </html>
    );
  }

  const metadata: Metadata = {
    title: publicConfig.branding.name,
    description: "Suivi et observabilité des tests",
    ...(config.branding.faviconUrl ? { icons: { icon: config.branding.faviconUrl } } : {}),
  };

  async function Home({ searchParams }: PageProps) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(await searchParams)) {
      const value = first(v);
      if (value !== null && !(k === "project" && value === "all")) params.set(k, value);
    }
    const query = params.toString();
    redirect(`${basePath}/dashboard${query ? `?${query}` : ""}`);
  }

  async function Dashboard({ searchParams }: PageProps) {
    ensureFeature("dashboard");
    const sp = await searchParams;
    const history = await (await loaders()).recentRuns({ project: first(sp.project) });
    return (
      <Suspense fallback={<Loading label="Chargement du tableau de bord…" />}>
        <DashboardClient history={history} />
      </Suspense>
    );
  }

  async function History({ searchParams }: PageProps) {
    ensureFeature("history");
    const sp = await searchParams;
    const history = await (await loaders()).recentRuns({ project: first(sp.project), limit: 200 });
    return (
      <Suspense fallback={<Loading label="Chargement de l'historique…" />}>
        <HistoryClient history={history} />
      </Suspense>
    );
  }

  async function Compare({ searchParams }: PageProps) {
    ensureFeature("compare");
    const sp = await searchParams;
    const history = await (await loaders()).recentRuns({ project: first(sp.project), limit: 50 });
    return (
      <Suspense fallback={<Loading label="Chargement de la comparaison…" />}>
        <CompareClient history={history} />
      </Suspense>
    );
  }

  async function Details({ searchParams }: PageProps) {
    ensureFeature("details");
    const sp = await searchParams;
    const run = await (await loaders()).runDetails({ runId: first(sp.id), project: first(sp.project) });
    return (
      <Suspense fallback={<Loading label="Chargement du rapport…" />}>
        <DetailsClient allRuns={run ? [run] : []} />
      </Suspense>
    );
  }

  async function Quality({ searchParams }: PageProps) {
    ensureFeature("quality");
    const sp = await searchParams;
    const views = await (await loaders()).quality({ project: first(sp.project) });
    return (
      <Suspense fallback={<Loading label="Chargement de la qualité…" />}>
        <QualityClient views={views} />
      </Suspense>
    );
  }

  async function TestPlan({ searchParams }: PageProps) {
    ensureFeature("testplan");
    const sp = await searchParams;
    const data = await loaders();
    const project = first(sp.project);
    const [suites, runs] = await Promise.all([data.testPlan({ project }), data.recentRuns({ project, limit: 1 })]);
    return (
      <Suspense fallback={<Loading label="Chargement du plan de test…" />}>
        <TestPlanClient initialTestPlan={suites} allRuns={runs} />
      </Suspense>
    );
  }

  async function Bugs({ searchParams }: PageProps) {
    ensureFeature("bugs");
    const sp = await searchParams;
    const views = await (await loaders()).bugs({ project: first(sp.project) });
    return (
      <Suspense fallback={<Loading label="Chargement des bugs…" />}>
        <BugsClient views={views} />
      </Suspense>
    );
  }

  async function Generator() {
    ensureFeature("generator");
    return (
      <Suspense fallback={<Loading label="Chargement du générateur Gherkin…" />}>
        <GeneratorClient />
      </Suspense>
    );
  }

  /** Page interne /design : thèmes, couleurs et composants, hors menu et non indexée. */
  async function Design() {
    ensureFeature("design");
    return (
      <Suspense fallback={<Loading label="Chargement du design system…" />}>
        <DesignClient instanceTheme={publicConfig.branding.theme} themes={THEME_IDS.map((id) => THEMES[id])} />
      </Suspense>
    );
  }

  // Les handlers de l'ingestion et du tracker sont créés au premier appel (base requise).
  let ingest: ReturnType<typeof createIngestHandlers> | null = null;
  async function ingestHandlers() {
    if (!ingest) {
      const { db } = await context();
      ingest = createIngestHandlers({
        db,
        config,
        env,
        ...(options.attachments ? { attachments: options.attachments } : {}),
        ...(options.fetch ? { fetch: options.fetch } : {}),
      });
    }
    return ingest;
  }

  /** `GET /api/attachments/[...key]` : sert une pièce jointe stockée par l'ingestion. */
  async function getAttachment(_request: Request, ctx: { params: Promise<{ key: string[] }> }) {
    const { key } = await ctx.params;
    const store = options.attachments;
    if (!store?.get || !key?.length) return new Response("Introuvable", { status: 404 });
    const file = await store.get(key.map(decodeURIComponent).join("/"));
    if (!file) return new Response("Introuvable", { status: 404 });
    return new Response(file.body as BodyInit, {
      headers: {
        "content-type": file.contentType,
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
        // Une pièce jointe HTML ou SVG ne doit pas s'exécuter sur l'origine de l'instance.
        "content-security-policy": "sandbox",
      },
    });
  }

  return {
    config,
    publicConfig,
    metadata,
    Layout,
    pages: { Home, Dashboard, History, Compare, Details, Quality, TestPlan, Bugs, Generator, Design },
    routes: {
      ingestRuns: async (request: Request) => (await ingestHandlers()).runs(request),
      ingestQuality: async (request: Request) => (await ingestHandlers()).quality(request),
      cronTrackers: async (request: Request) => {
        const { db } = await context();
        return createTrackerSyncHandler({ db, config, env, ...(options.fetch ? { fetch: options.fetch } : {}) })(request);
      },
      getAttachment,
      generateGherkin: async (request: Request) =>
        config.features.generator
          ? generateGherkin(request, env, options.fetch)
          : Response.json({ error: "Générateur désactivé" }, { status: 404 }),
    },
    /** Accès direct aux données, pour des pages propres à l'instance. */
    loaders,
  };
}

export type QaHub = ReturnType<typeof createQaHub>;
