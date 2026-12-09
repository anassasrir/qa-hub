export interface SendOptions {
  fetch?: typeof fetch;
  /** Attente entre deux essais (remplaçable dans les tests). */
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** Délais avant chaque nouvel essai : 2 relances par défaut. */
  retryDelaysMs?: number[];
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  body: unknown;
  attempts: number;
  error?: string;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * POST JSON vers qa-hub. Réessaie sur erreur réseau, délai dépassé, 429 et 5xx ; jamais sur
 * une autre erreur 4xx (jeton faux, payload invalide : réessayer ne changerait rien).
 * Ne lève jamais d'exception.
 */
export async function postJson(url: string, token: string, payload: unknown, options: SendOptions = {}): Promise<SendResult> {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const delays = options.retryDelaysMs ?? [1000, 3000];
  const body = JSON.stringify(payload);
  let last: SendResult = { ok: false, status: null, body: null, attempts: 0 };

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    if (attempt > 0) await sleep(delays[attempt - 1]!);
    try {
      const response = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "user-agent": "qa-hub-reporter" },
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      });
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Réponse non JSON (proxy, page d'erreur) : gardée telle quelle.
      }
      last = { ok: response.ok, status: response.status, body: parsed, attempts: attempt + 1 };
      if (response.ok || (response.status < 500 && response.status !== 429)) return last;
    } catch (error) {
      last = { ok: false, status: null, body: null, attempts: attempt + 1, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return last;
}
