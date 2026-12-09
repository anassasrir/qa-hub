import type { QaHubDb } from "./client";
import { issueRepository, syncStateRepository } from "./repositories/issues";
import { projectRepository } from "./repositories/projects";
import { qualityRepository } from "./repositories/quality";
import { runRepository } from "./repositories/runs";

export * from "./client";
export * as schema from "./schema";
export * from "./schema";
export * from "./repositories/issues";
export * from "./repositories/projects";
export * from "./repositories/quality";
export * from "./repositories/runs";

/** Tous les repositories branchés sur une même base. */
export function createRepositories(db: QaHubDb) {
  return {
    projects: projectRepository(db),
    runs: runRepository(db),
    quality: qualityRepository(db),
    issues: issueRepository(db),
    syncState: syncStateRepository(db),
  };
}

export type QaHubRepositories = ReturnType<typeof createRepositories>;
