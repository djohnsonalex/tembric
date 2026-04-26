import type { RuntimeBundle } from "@tembric/project-spec";
import type { FastifyInstance, FastifyReply } from "fastify";

import type { RuntimeOptions } from "../config.js";
import { RuntimeRouteError } from "../errors.js";

export interface RuntimeBundleSummary {
  bundle_id: string;
  created_at: string;
  activated_at: string | null;
  project_id: string;
  project_name: string;
  prompt_count: number;
  prompts: Array<{
    slug: string;
    published_version: number;
    labels: Record<string, number>;
  }>;
}

export function createBundleSummary(
  bundle: RuntimeBundle,
  activatedAt: string | null
): RuntimeBundleSummary {
  return {
    bundle_id: bundle.bundle_id,
    created_at: bundle.created_at,
    activated_at: activatedAt,
    project_id: bundle.project.project_id,
    project_name: bundle.project.project_name,
    prompt_count: bundle.prompts.length,
    prompts: bundle.prompts.map((prompt) => ({
      slug: prompt.slug,
      published_version: prompt.published_version,
      labels: prompt.labels
    }))
  };
}

function respondWithRuntimeError(reply: FastifyReply, error: RuntimeRouteError) {
  return reply.code(error.statusCode).send({
    error: {
      code: error.code,
      message: error.message
    }
  });
}

function ensureDeployAuthorized(authorization: string | undefined, options: RuntimeOptions): RuntimeRouteError | undefined {
  if (!options.deploy.deployToken) {
    return new RuntimeRouteError(
      "DEPLOY_TOKEN_NOT_CONFIGURED",
      "Remote deploy status is disabled because TEMBRIC_DEPLOY_TOKEN is not configured.",
      500
    );
  }

  if (authorization !== `Bearer ${options.deploy.deployToken}`) {
    return new RuntimeRouteError(
      "UNAUTHORIZED_DEPLOY",
      "Deploy status requests must include a valid bearer token.",
      401
    );
  }

  return undefined;
}

export function registerInternalDeployStatusRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.get(
    "/internal/deploy/status",
    async (request, reply) => {
      const authorizationError = ensureDeployAuthorized(request.headers.authorization, options);

      if (authorizationError) {
        return respondWithRuntimeError(reply, authorizationError);
      }

      const deployStatus = options.runtimeState.getDeployStatus();

      return reply.send({
        ok: true,
        active_source: deployStatus.active_source,
        project_root: deployStatus.project_root,
        bundle_path: deployStatus.bundle_path ?? options.deploy.bundlePath,
        bundle: deployStatus.bundle
          ? createBundleSummary(deployStatus.bundle, deployStatus.activated_at)
          : null
      });
    }
  );
}
