import type { StatusCategory, TrackerType } from "../config/trackers";

/** Ticket lu depuis un tracker, déjà ramené au modèle commun. */
export interface NormalizedIssue {
  trackerType: TrackerType;
  externalId: string;
  title: string;
  /** Statut tel que le tracker l'exprime (`open`, `closed`, libellé « en cours »…). */
  rawStatus: string;
  statusCategory: StatusCategory;
  priority: string | null;
  url: string;
  isBug: boolean;
  labels: string[];
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

export interface NewIssue {
  title: string;
  body: string;
  labels?: string[];
}

export interface TrackerCapabilities {
  /** Lecture des tickets (synchronisation, métriques de bugs). */
  read: boolean;
  /** Création de tickets (sur échec d'un test). */
  create: boolean;
  /** Commentaires sur un ticket existant (non utilisé en V1). */
  comment: boolean;
}

export interface IssueTracker {
  type: TrackerType;
  capabilities: TrackerCapabilities;
  /** URL d'un ticket ; `null` si le tracker n'en a pas ou si la config est incomplète. */
  buildUrl(id: string): string | null;
  /** Tickets modifiés depuis `since` (tous si absent), les plus anciens d'abord. */
  listIssues?(since?: Date): AsyncIterable<NormalizedIssue>;
  createIssue?(input: NewIssue): Promise<NormalizedIssue>;
}

/** Erreur d'appel à l'API d'un tracker (réseau, droits, quota). */
export class TrackerError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TrackerError";
  }
}
