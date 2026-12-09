import { defineConfig } from "drizzle-kit";

/** Les migrations sont livrées avec le package : chaque instance les applique telles quelles. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
