import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFileAttachmentStore, createMemoryAttachmentStore } from "./attachments";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "qa-hub-attachments-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const bytes = (s: string) => new TextEncoder().encode(s);

describe("stores de pièces jointes", () => {
  it("relit ce qui a été écrit, avec son type, et écrase une clé existante", async () => {
    for (const store of [createMemoryAttachmentStore(), createFileAttachmentStore(dir)]) {
      await store.put("demo/local/run-1/abc/0/0-screenshot", bytes("v1"), "image/png");
      await store.put("demo/local/run-1/abc/0/0-screenshot", bytes("v2"), "image/png");
      const file = await store.get!("demo/local/run-1/abc/0/0-screenshot");
      expect(file?.contentType).toBe("image/png");
      expect(new TextDecoder().decode(file?.body)).toBe("v2");
      expect(await store.get!("demo/inconnu")).toBeNull();
    }
  });

  it("refuse une clé qui sort du dossier", async () => {
    const store = createFileAttachmentStore(dir);
    await expect(store.put("../evasion", bytes("x"), "text/plain")).rejects.toThrow(/invalide/);
    expect(await store.get!("../../etc/passwd")).toBeNull();
  });
});
