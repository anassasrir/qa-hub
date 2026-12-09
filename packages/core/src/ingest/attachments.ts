import { createHash } from "node:crypto";

/**
 * Stockage objet des pièces jointes (Vercel Blob, S3…), fourni par l'instance.
 * `put` doit écraser une clé existante : l'ingestion rejouée réécrit les mêmes clés.
 */
export interface AttachmentStore {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
}

/** Store en mémoire, pour les tests et le développement local. */
export function createMemoryAttachmentStore() {
  const files = new Map<string, { body: Uint8Array; contentType: string }>();
  const store: AttachmentStore & { files: typeof files } = {
    files,
    async put(key, body, contentType) {
      files.set(key, { body, contentType });
    },
  };
  return store;
}

const safeSegment = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 120) || "_";

/**
 * Clé déterministe d'une pièce jointe : même run, même test, même tentative → même clé.
 * Le test est désigné par un condensat de (fichier, titre, projet de navigateur).
 */
export function attachmentKey(parts: {
  projectSlug: string;
  provider: string;
  externalRunId: string;
  file: string;
  title: string;
  browserProject: string;
  attempt: number;
  index: number;
  name: string;
}): string {
  const test = createHash("sha256")
    .update(`${parts.file}\u0000${parts.title}\u0000${parts.browserProject}`)
    .digest("hex")
    .slice(0, 16);
  return [
    safeSegment(parts.projectSlug),
    safeSegment(parts.provider),
    safeSegment(parts.externalRunId),
    test,
    String(parts.attempt),
    `${parts.index}-${safeSegment(parts.name)}`,
  ].join("/");
}
