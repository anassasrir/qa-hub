import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildJsonSchema } from "./json-schema";

describe("JSON Schema", () => {
  it("est à jour avec le schéma zod (pnpm schema:generate)", () => {
    const file = fileURLToPath(new URL("../../../../schemas/qa-hub.config.schema.json", import.meta.url));
    const committed = JSON.parse(readFileSync(file, "utf8"));
    expect(committed).toEqual(buildJsonSchema());
  });

  it("décrit les sections de premier niveau", () => {
    const schema = buildJsonSchema() as { properties: Record<string, unknown> };
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining(["branding", "projects", "tracker", "ingest", "auth"]),
    );
  });
});
