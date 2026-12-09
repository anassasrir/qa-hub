/**
 * Génère le JSON Schema de la configuration à partir du schéma zod, pour
 * l'autocomplétion des fichiers de configuration JSON dans l'IDE.
 * Usage : pnpm --filter @anassasrir/qa-hub-core schema:generate
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildJsonSchema } from "../src/config/json-schema";

const target = fileURLToPath(new URL("../../../schemas/qa-hub.config.schema.json", import.meta.url));
writeFileSync(target, `${JSON.stringify(buildJsonSchema(), null, 2)}\n`);
console.log(`Schéma écrit dans ${target}`);
