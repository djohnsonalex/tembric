import { resolvePublishedPrompt } from "@tembric/core";
import type { LoadedProject } from "@tembric/project-spec";
import type { FastifyInstance } from "fastify";

import { ensureBearerTokenAuthorized } from "../auth.js";
import type { RuntimeOptions } from "../config.js";
import { RuntimeRouteError } from "../errors.js";
import {
  executePromptVersion,
  mapRuntimeExecutionError
} from "../execution/execute-prompt-version.js";

interface RunPromptParams {
  slug: string;
}

interface RunPromptBody {
  variables: Record<string, unknown>;
}

const runPromptBodySchema = {
  type: "object",
  properties: {
    variables: {
      type: "object"
    }
  },
  required: ["variables"],
  additionalProperties: false
} as const;

function respondWithRuntimeError(reply: { code: (statusCode: number) => { send: (body: unknown) => unknown } }, error: RuntimeRouteError) {
  return reply.code(error.statusCode).send({
    error: {
      code: error.code,
      message: error.message
    }
  });
}

function ensureProjectLoaded(project: LoadedProject, slug: string) {
  try {
    return resolvePublishedPrompt(project, slug);
  } catch (error) {
    const message = error instanceof Error ? error.message : `Prompt "${slug}" was not found.`;
    throw new RuntimeRouteError("PROMPT_NOT_FOUND", message, 404);
  }
}

function ensureExecutionAuthorized(authorization: string | undefined, options: RuntimeOptions): RuntimeRouteError | undefined {
  if (!options.execution.executionToken) {
    return undefined;
  }

  return ensureBearerTokenAuthorized(
    authorization,
    options.execution.executionToken,
    "UNAUTHORIZED_EXECUTION",
    "Prompt execution requests must include a valid bearer token."
  );
}

function getPublicWarnings(issues: Array<{ code: string; severity: string; message: string }>) {
  const warnings = issues
    .filter((issue) => issue.severity === "warning")
    .map((issue) => ({
      code: issue.code,
      message: issue.message
    }));

  return warnings.length > 0 ? warnings : undefined;
}

export function registerRunPublishedPromptRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Params: RunPromptParams; Body: RunPromptBody }>(
    "/v1/prompts/:slug/run",
    {
      preValidation: (request, reply, done) => {
        const authorizationError = ensureExecutionAuthorized(request.headers.authorization, options);

        if (authorizationError) {
          respondWithRuntimeError(reply, authorizationError);
          return;
        }

        done();
      },
      schema: {
        body: runPromptBodySchema
      }
    },
    async (request, reply) => {
      try {
        const project = await options.runtimeState.loadActiveProject();
        const resolvedPrompt = ensureProjectLoaded(project, request.params.slug);
        const execution = await executePromptVersion(resolvedPrompt.version, request.body.variables, {
          intent: "published",
          providerRegistry: options.providerRegistry
        });

        const warnings = getPublicWarnings(execution.issues);

        return reply.send({
          ...execution.response,
          ...(warnings ? { warnings } : {})
        });
      } catch (error) {
        request.log.error(error);
        return respondWithRuntimeError(reply, mapRuntimeExecutionError(error));
      }
    }
  );
}
