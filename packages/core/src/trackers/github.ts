import type { GithubTrackerConfig, StatusCategory } from "../config/trackers";
import { TrackerError, type IssueTracker, type NewIssue, type NormalizedIssue } from "./types";
import { buildIssueUrl } from "./url";

export interface GithubTrackerOptions {
  /** Dépôt du projet, utilisé quand le tracker n'en déclare pas. */
  projectRepo?: string;
  /** Jeton d'API (lecture d'un dépôt privé, création d'issues). */
  token?: string;
  fetch?: typeof fetch;
  apiUrl?: string;
}

/** Forme utile d'une issue de l'API REST GitHub. */
interface GithubIssue {
  number: number;
  title: string;
  state: "open" | "closed";
  state_reason?: string | null;
  html_url: string;
  labels: (string | { name?: string })[];
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  pull_request?: unknown;
}

const PRIORITY_LABEL = /^(priority[\s:/-]*\S+|p[0-4])$/i;

function nextLink(header: string | null): string | null {
  return header?.match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;
}

/**
 * Tracker GitHub Issues, complet : lecture (avec regroupement des statuts) et création.
 *
 * Statut : fermé → `done` ; ouvert avec un libellé de `inProgressLabels` → `in_progress` ;
 * sinon `todo`. `statusMapping` (clé : statut brut ou libellé) prend le pas sur ces règles.
 */
export function createGithubTracker(config: GithubTrackerConfig, options: GithubTrackerOptions = {}): IssueTracker {
  const repo = config.repo ?? options.projectRepo;
  const doFetch = options.fetch ?? fetch;
  const api = (options.apiUrl ?? "https://api.github.com").replace(/\/+$/, "");
  const lower = (xs: readonly string[]) => new Set(xs.map((x) => x.toLowerCase()));
  const bugLabels = lower(config.bugLabels);
  const inProgressLabels = lower(config.inProgressLabels);
  const mapping = new Map(Object.entries(config.statusMapping).map(([k, v]) => [k.toLowerCase(), v]));

  function headers(): Record<string, string> {
    return {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "qa-hub",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    };
  }

  async function call(url: string, init: RequestInit = {}) {
    const response = await doFetch(url, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string>) } });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new TrackerError(`GitHub ${init.method ?? "GET"} ${url} : ${response.status} ${detail.slice(0, 200)}`, response.status);
    }
    return response;
  }

  function normalize(issue: GithubIssue): NormalizedIssue {
    const labels = issue.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean);
    const lowered = labels.map((l) => l.toLowerCase());
    const progress = issue.state === "open" ? labels.find((l) => inProgressLabels.has(l.toLowerCase())) : undefined;
    const rawStatus = issue.state === "closed" ? `closed${issue.state_reason ? `:${issue.state_reason}` : ""}` : (progress ?? "open");

    let statusCategory: StatusCategory = issue.state === "closed" ? "done" : progress ? "in_progress" : "todo";
    for (const key of [rawStatus, issue.state, ...lowered]) {
      const mapped = mapping.get(key.toLowerCase());
      if (mapped) {
        statusCategory = mapped;
        break;
      }
    }

    return {
      trackerType: "github",
      externalId: String(issue.number),
      title: issue.title,
      rawStatus,
      statusCategory,
      priority: labels.find((l) => PRIORITY_LABEL.test(l)) ?? null,
      url: issue.html_url,
      isBug: lowered.some((l) => bugLabels.has(l)),
      labels,
      createdAt: new Date(issue.created_at),
      updatedAt: new Date(issue.updated_at),
      resolvedAt: issue.closed_at ? new Date(issue.closed_at) : null,
    };
  }

  function requireRepo(): string {
    if (!repo) throw new TrackerError("Tracker GitHub sans dépôt : renseigner `tracker.repo` ou `repo` du projet");
    return repo;
  }

  return {
    type: "github",
    capabilities: { read: Boolean(repo), create: Boolean(repo && options.token), comment: false },
    buildUrl: (id) => buildIssueUrl(config, id, options.projectRepo),

    async *listIssues(since?: Date) {
      const params = new URLSearchParams({ state: "all", sort: "updated", direction: "asc", per_page: "100" });
      if (since) params.set("since", since.toISOString());
      let url: string | null = `${api}/repos/${requireRepo()}/issues?${params}`;
      while (url) {
        const response = await call(url);
        const page = (await response.json()) as GithubIssue[];
        // L'API mélange issues et pull requests : on ne garde que les issues.
        for (const issue of page) if (!issue.pull_request) yield normalize(issue);
        url = nextLink(response.headers.get("link"));
      }
    },

    async createIssue(input: NewIssue) {
      if (!options.token) throw new TrackerError("Création d'issue GitHub impossible : jeton absent");
      const response = await call(`${api}/repos/${requireRepo()}/issues`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: input.title, body: input.body, labels: input.labels ?? [] }),
      });
      return normalize((await response.json()) as GithubIssue);
    },
  };
}
