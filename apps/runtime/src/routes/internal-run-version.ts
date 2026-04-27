import { promptDraftSchema, validatePromptDraft } from "@tembric/project-spec";
import type { FastifyInstance } from "fastify";

import type { RuntimeOptions } from "../config.js";
import { RuntimeRouteError } from "../errors.js";
import {
  executePromptVersion,
  mapRuntimeExecutionError
} from "../execution/execute-prompt-version.js";

interface InternalRunVersionBody {
  prompt_version: unknown;
  variables: Record<string, unknown>;
}

const internalRunVersionBodySchema = {
  type: "object",
  properties: {
    prompt_version: promptDraftSchema,
    variables: {
      type: "object"
    }
  },
  required: ["prompt_version", "variables"],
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

export function registerInternalRunVersionRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Body: InternalRunVersionBody }>(
    "/internal/run-version",
    {
      schema: {
        body: internalRunVersionBodySchema
      }
    },
    async (request, reply) => {
      if (options.mode === "bundle") {
        return respondWithRuntimeError(
          reply,
          new RuntimeRouteError(
            "PLAYGROUND_EXECUTION_DISABLED",
            "Draft playground execution is disabled when TEMBRIC_RUNTIME_MODE is set to bundle.",
            403
          )
        );
      }

      const validatedPromptVersion = validatePromptDraft(request.body.prompt_version);

      if (!validatedPromptVersion.ok) {
        return respondWithRuntimeError(
          reply,
          new RuntimeRouteError(
            "INVALID_PROMPT_VERSION",
            `Prompt draft is invalid. ${validatedPromptVersion.errors.join("; ")}`,
            400
          )
        );
      }

      try {
        const execution = await executePromptVersion(validatedPromptVersion.value, request.body.variables, {
          intent: "playground",
          providerRegistry: options.providerRegistry
        });

        return reply.send({
          ...execution.response,
          issues: execution.issues
        });
      } catch (error) {
        request.log.error(error);
        return respondWithRuntimeError(reply, mapRuntimeExecutionError(error));
      }
    }
  );
}
