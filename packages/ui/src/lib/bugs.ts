/** Ticket tel qu'affiché sur la page des bugs. */
export interface BugIssue {
  id: number;
  externalId: string;
  title: string | null;
  url: string;
  statusCategory: "todo" | "in_progress" | "done";
  rawStatus: string | null;
  priority: string | null;
  isBug: boolean;
  createdAt: string | null;
  resolvedAt: string | null;
  tests: { file: string; title: string }[];
}

export interface BugsView {
  project: { slug: string; label: string };
  /** Type de tracker du projet (github, jira…). */
  trackerType: string;
  /** Le tracker est lu par qa-hub : statuts à jour et indicateurs disponibles. */
  canRead: boolean;
  /** Indicateurs sur la fenêtre `windowDays` ; absents si le tracker n'est pas lu. */
  metrics: { open: number; resolved: number; mttrHours: number | null; windowDays: number } | null;
  issues: BugIssue[];
}
