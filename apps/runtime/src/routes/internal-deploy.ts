import { validateRuntimeBundle } from "@tembric/project-spec";
import type { FastifyInstance, FastifyReply } from "fastify";

import type { RuntimeOptions } from "../config.js";
import { persistRuntimeBundleAtomically } from "../deploy/bundle-store.js";
import { RuntimeRouteError } from "../errors.js";
import { createBundleSummary } from "./internal-deploy-status.js";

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
      "Remote deploy is disabled because TEMBRIC_DEPLOY_TOKEN is not configured.",
      500
    );
  }

  if (authorization !== `Bearer ${options.deploy.deployToken}`) {
    return new RuntimeRouteError(
      "UNAUTHORIZED_DEPLOY",
      "Deploy requests must include a valid bearer token.",
      401
    );
  }

  return undefined;
}

export function registerInternalDeployRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Body: unknown }>(
    "/internal/deploy",
    async (request, reply) => {
      const authorizationError = ensureDeployAuthorized(request.headers.authorization, options);

      if (authorizationError) {
        return respondWithRuntimeError(reply, authorizationError);
      }

      const validation = validateRuntimeBundle(request.body);

      if (!validation.ok) {
        return respondWithRuntimeError(
          reply,
          new RuntimeRouteError(
            "MALFORMED_BUNDLE",
            `Runtime bundle is invalid. ${validation.errors.join("; ")}`,
            400
          )
        );
      }

      try {
        await persistRuntimeBundleAtomically(options.deploy.bundlePath, validation.value);
        options.runtimeState.activateBundle({
          bundle: validation.value,
          bundlePath: options.deploy.bundlePath
        });

        return reply.send({
          ok: true,
          bundle: createBundleSummary(
            validation.value,
            options.runtimeState.getDeployStatus().activated_at
          )
        });
      } catch (error) {
        request.log.error(error);

        return respondWithRuntimeError(
          reply,
          new RuntimeRouteError(
            "BUNDLE_PERSISTENCE_ERROR",
            error instanceof Error ? error.message : "Failed to persist runtime bundle.",
            500
          )
        );
      }
    }
  );
}
