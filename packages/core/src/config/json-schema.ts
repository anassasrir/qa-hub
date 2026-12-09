import { z } from "zod";
import { qaHubConfigSchema } from "./schema";

/** JSON Schema de la configuration telle qu'écrite (valeurs par défaut facultatives). */
export function buildJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(qaHubConfigSchema, { io: "input", unrepresentable: "any" }),
    title: "QaHubConfig",
    description: "Configuration d'une instance qa-hub",
  };
}
