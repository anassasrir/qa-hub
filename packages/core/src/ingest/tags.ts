import type { TrackerConfig } from "../config/trackers";
import type { IssueLinkKind } from "../db/schema";

export interface IssueTagRef {
  id: string;
  kind: IssueLinkKind;
}

/** Nature du lien d'après le préfixe : `@story:` → story, `@epic:` → epic, sinon bug. */
function kindOf(prefix: string): IssueLinkKind {
  const p = prefix.toLowerCase();
  if (p.includes("epic")) return "epic";
  if (p.includes("story")) return "story";
  return "bug";
}

/**
 * Références d'issues portées par un test : ses tags et les jetons `@…` de son titre, qui
 * commencent par l'un des `tagPrefixes` du tracker (ex. `@bug:123`). Si `ticketRegex` est
 * défini, l'identifiant doit le respecter entièrement. Sans tracker, aucune référence.
 */
export function parseIssueTags(tracker: TrackerConfig, tags: readonly string[], title = ""): IssueTagRef[] {
  if (tracker.type === "none") return [];
  const prefixes = [...tracker.tagPrefixes].sort((a, b) => b.length - a.length);
  const pattern = tracker.ticketRegex ? new RegExp(`^(?:${tracker.ticketRegex})$`) : null;
  const tokens = [...tags, ...(title.match(/@\S+/g) ?? [])];

  const refs = new Map<string, IssueTagRef>();
  for (const token of tokens) {
    const prefix = prefixes.find((p) => token.toLowerCase().startsWith(p.toLowerCase()));
    if (!prefix) continue;
    const id = token.slice(prefix.length).replace(/^#/, "").replace(/[),.;]+$/, "");
    if (!id || (pattern && !pattern.test(id))) continue;
    if (!refs.has(id)) refs.set(id, { id, kind: kindOf(prefix) });
  }
  return [...refs.values()];
}
