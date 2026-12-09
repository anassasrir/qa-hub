import { fileURLToPath } from "node:url";

/**
 * Dossier des migrations livrées avec le package, à passer au `migrate()` du pilote choisi.
 * Exposé à part (`@anassasrir/qa-hub-core/migrations`) : il s'appuie sur `import.meta.url`, que les
 * bundlers (Next) ne savent pas résoudre vers un dossier. Il sert aux scripts, pas aux pages.
 */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));
