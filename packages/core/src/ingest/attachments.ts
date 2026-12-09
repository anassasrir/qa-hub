import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Stockage objet des pièces jointes (Vercel Blob, S3…), fourni par l'instance.
 * `put` doit écraser une clé existante : l'ingestion rejouée réécrit les mêmes clés.
 */
export interface AttachmentStore {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Relit une pièce jointe pour la servir ; facultatif si le store expose des URL publiques. */
  get?(key: string): Promise<{ body: Uint8Array; contentType: string } | null>;
}

/** Store en mémoire, pour les tests et le développement local. */
export function createMemoryAttachmentStore() {
  const files = new Map<string, { body: Uint8Array; contentType: string }>();
  const store: AttachmentStore & { files: typeof files } = {
    files,
    async put(key, body, contentType) {
      files.set(key, { body, contentType });
    },
    async get(key) {
      return files.get(key) ?? null;
    },
  };
  return store;
}

/**
 * Store sur disque, pour le développement local. Refuse toute clé qui sortirait du dossier.
 * Le type de contenu est conservé à côté du fichier (`<clé>.content-type`).
 */
export function createFileAttachmentStore(dir: string): AttachmentStore {
  const root = path.resolve(dir);
  const resolve = (key: string) => {
    const target = path.resolve(root, key);
    if (!target.startsWith(root + path.sep)) throw new Error(`Clé de pièce jointe invalide : ${key}`);
    return target;
  };
  return {
    async put(key, body, contentType) {
      const target = resolve(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
      await writeFile(`${target}.content-type`, contentType);
    },
    async get(key) {
      let target: string;
      try {
        target = resolve(key);
      } catch {
        return null;
      }
      try {
        const [body, contentType] = await Promise.all([
          readFile(target),
          readFile(`${target}.content-type`, "utf8").catch(() => "application/octet-stream"),
        ]);
        return { body: new Uint8Array(body), contentType };
      } catch {
        return null;
      }
    },
  };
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
