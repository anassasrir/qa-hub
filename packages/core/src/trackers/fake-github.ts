/**
 * Faux serveur de l'API GitHub Issues, pour les tests : rejoue les fixtures enregistrées
 * (`fixtures/github-issues-page-*.json`), avec pagination `Link`, filtre `since` et création.
 */
import page1 from "./fixtures/github-issues-page-1.json" with { type: "json" };
import page2 from "./fixtures/github-issues-page-2.json" with { type: "json" };

type Issue = (typeof page1)[number] | (typeof page2)[number];

export interface FakeGithubCall {
  method: string;
  url: URL;
  headers: Headers;
  body?: unknown;
}

export function createFakeGithub(options: { repo?: string; pageSize?: number } = {}) {
  const repo = options.repo ?? "acme/shop";
  const pageSize = options.pageSize ?? 3;
  const issues: Issue[] = [...page1, ...page2];
  const calls: FakeGithubCall[] = [];
  let nextNumber = 100;
  /** Statut HTTP à renvoyer au prochain appel (puis retour à la normale). */
  let failNext: number | null = null;

  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, headers: new Headers(init?.headers), body });

    if (failNext) {
      const status = failNext;
      failNext = null;
      return json(status, { message: "Erreur simulée" });
    }
    if (url.pathname !== `/repos/${repo}/issues`) return json(404, { message: "Not Found" });

    if (method === "POST") {
      const now = "2026-12-09T08:00:00Z";
      const created: Issue = {
        number: nextNumber++,
        title: body.title,
        state: "open",
        state_reason: null,
        html_url: `https://github.com/${repo}/issues/${nextNumber - 1}`,
        labels: (body.labels ?? []).map((name: string) => ({ name })),
        created_at: now,
        updated_at: now,
        closed_at: null,
      };
      issues.push(created);
      return json(201, created);
    }

    const since = url.searchParams.get("since");
    const matching = issues
      .filter((i) => !since || i.updated_at >= since.replace(/\.\d{3}Z$/, "Z"))
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    const page = Number(url.searchParams.get("page") ?? "1");
    const slice = matching.slice((page - 1) * pageSize, page * pageSize);
    const headers: Record<string, string> = {};
    if (page * pageSize < matching.length) {
      const next = new URL(url);
      next.searchParams.set("page", String(page + 1));
      headers.link = `<${next.href}>; rel="next"`;
    }
    return json(200, slice, headers);
  };

  return {
    fetch: fetchImpl,
    calls,
    issues,
    failNextWith(status: number) {
      failNext = status;
    },
    /** Simule une modification côté GitHub (ex. fermeture d'une issue). */
    update(number: number, changes: Partial<Issue>) {
      const issue = issues.find((i) => i.number === number);
      if (issue) Object.assign(issue, changes);
    },
  };
}
