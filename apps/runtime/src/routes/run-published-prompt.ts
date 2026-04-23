import { resolvePublishedPrompt } from "@tembric/core";
import {
  loadProject,
  type LoadedProject
} from "@tembric/project-spec";
import type { FastifyInstance } from "fastify";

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

export function registerRunPublishedPromptRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Params: RunPromptParams; Body: RunPromptBody }>(
    "/v1/prompts/:slug/run",
    {
      schema: {
        body: runPromptBodySchema
      }
    },
    async (request, reply) => {
      try {
        const project = await loadProject(options.runtimeState.getProjectRoot());
        const resolvedPrompt = ensureProjectLoaded(project, request.params.slug);
        const execution = await executePromptVersion(resolvedPrompt.version, request.body.variables, {
          intent: "published",
          providerRegistry: options.providerRegistry
        });

        return reply.send(execution.response);
      } catch (error) {
        request.log.error(error);
        return respondWithRuntimeError(reply, mapRuntimeExecutionError(error));
      }
    }
  );
}
