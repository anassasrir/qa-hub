/** Contexte du run, déduit des variables d'environnement de la CI. */
export interface CiContext {
  provider: "github" | "gitlab" | "azure" | "local";
  /** Identifiant du run côté CI : avec le projet et le fournisseur, il forme la clé du run. */
  externalRunId: string;
  runUrl?: string;
  branch?: string;
  commitSha?: string;
  source: "ci" | "local" | "schedule";
}

type Env = Record<string, string | undefined>;

const stripRef = (ref: string | undefined) => ref?.replace(/^refs\/(heads|tags)\//, "") || undefined;

/**
 * GitHub Actions, GitLab CI et Azure Pipelines sont reconnus ; sinon, run local.
 *
 * L'identifiant inclut le job : deux jobs d'un même workflow qui publient pour le même projet ne
 * s'écrasent pas, et relancer un job remplace son run précédent. `QA_HUB_RUN_ID` impose un
 * identifiant ; `QA_HUB_RUN_SUFFIX` en distingue plusieurs dans un même job (shards).
 */
export function detectCi(env: Env, now: Date = new Date()): CiContext {
  let ctx: CiContext;

  if (env.GITHUB_ACTIONS === "true") {
    const server = env.GITHUB_SERVER_URL ?? "https://github.com";
    ctx = {
      provider: "github",
      externalRunId: [env.GITHUB_RUN_ID, env.GITHUB_RUN_ATTEMPT ?? "1", env.GITHUB_JOB].filter(Boolean).join("-"),
      runUrl: env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY ? `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : undefined,
      // Sur une pull request, GITHUB_REF_NAME vaut « 123/merge » : la branche source est plus parlante.
      branch: env.GITHUB_HEAD_REF || stripRef(env.GITHUB_REF_NAME),
      commitSha: env.GITHUB_SHA,
      source: env.GITHUB_EVENT_NAME === "schedule" ? "schedule" : "ci",
    };
  } else if (env.GITLAB_CI === "true") {
    ctx = {
      provider: "gitlab",
      externalRunId: [env.CI_PIPELINE_ID, env.CI_JOB_NAME].filter(Boolean).join("-"),
      runUrl: env.CI_JOB_URL ?? env.CI_PIPELINE_URL,
      branch: env.CI_MERGE_REQUEST_SOURCE_BRANCH_NAME || env.CI_COMMIT_BRANCH || env.CI_COMMIT_REF_NAME,
      commitSha: env.CI_COMMIT_SHA,
      source: env.CI_PIPELINE_SOURCE === "schedule" ? "schedule" : "ci",
    };
  } else if (env.TF_BUILD?.toLowerCase() === "true") {
    const collection = env.SYSTEM_COLLECTIONURI?.replace(/\/?$/, "/");
    ctx = {
      provider: "azure",
      externalRunId: [env.BUILD_BUILDID, env.SYSTEM_JOBATTEMPT, env.SYSTEM_JOBNAME ?? env.AGENT_JOBNAME].filter(Boolean).join("-"),
      runUrl:
        collection && env.SYSTEM_TEAMPROJECT && env.BUILD_BUILDID
          ? `${collection}${encodeURIComponent(env.SYSTEM_TEAMPROJECT)}/_build/results?buildId=${env.BUILD_BUILDID}`
          : undefined,
      branch: stripRef(env.SYSTEM_PULLREQUEST_SOURCEBRANCH) || stripRef(env.BUILD_SOURCEBRANCH),
      commitSha: env.BUILD_SOURCEVERSION,
      source: env.BUILD_REASON === "Schedule" ? "schedule" : "ci",
    };
  } else {
    ctx = {
      provider: "local",
      externalRunId: `local-${now.toISOString().replace(/[:.]/g, "-")}`,
      branch: env.QA_HUB_BRANCH,
      commitSha: env.QA_HUB_COMMIT,
      source: "local",
    };
  }

  if (env.QA_HUB_RUN_ID) ctx.externalRunId = env.QA_HUB_RUN_ID;
  if (!ctx.externalRunId) ctx.externalRunId = `${ctx.provider}-${now.getTime()}`;
  if (env.QA_HUB_RUN_SUFFIX) ctx.externalRunId += `-${env.QA_HUB_RUN_SUFFIX}`;
  if (env.QA_HUB_BRANCH) ctx.branch = env.QA_HUB_BRANCH;
  return ctx;
}
