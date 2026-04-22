import { performance } from "node:perf_hooks";

import { renderTemplate, resolvePublishedPrompt } from "@tembric/core";
import {
  loadProject,
  validateDataAgainstSchema,
  type LoadedProject
} from "@tembric/project-spec";
import {
  ProviderConfigurationError,
  ProviderRequestError,
  ProviderResponseFormatError,
  resolveExecutionPlan
} from "@tembric/providers";
import type { FastifyInstance } from "fastify";

import type { RuntimeOptions } from "../config.js";
import { RuntimeRouteError } from "../errors.js";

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

function ensureValidVariables(schema: Record<string, unknown>, variables: unknown): Record<string, unknown> {
  const validation = validateDataAgainstSchema<Record<string, unknown>>(schema, variables);

  if (!validation.ok) {
    throw new RuntimeRouteError(
      "INVALID_VARIABLES",
      `Prompt variables are invalid. ${validation.errors.join("; ")}`,
      400
    );
  }

  return validation.value;
}

function ensureValidStructuredOutput(schema: Record<string, unknown>, output: unknown): unknown {
  const validation = validateDataAgainstSchema(schema, output);

  if (!validation.ok) {
    throw new RuntimeRouteError(
      "INVALID_STRUCTURED_OUTPUT",
      `Provider returned structured output that does not match the prompt schema. ${validation.errors.join("; ")}`,
      502
    );
  }

  return validation.value;
}

function normalizeStructuredOutput(executionOutput: { kind: "text"; text: string } | { kind: "json"; json: unknown }): unknown {
  if (executionOutput.kind === "json") {
    return executionOutput.json;
  }

  try {
    return JSON.parse(executionOutput.text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
    throw new RuntimeRouteError(
      "INVALID_STRUCTURED_OUTPUT",
      `Provider returned structured output that was not valid JSON. ${message}`,
      502
    );
  }
}

function capabilityIssueToRuntimeError(issue: { code: string; message: string }): RuntimeRouteError {
  return new RuntimeRouteError(issue.code, issue.message, 400);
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
      const startedAt = performance.now();

      try {
        const project = await loadProject(options.projectRoot);
        const resolvedPrompt = ensureProjectLoaded(project, request.params.slug);
        const variables = ensureValidVariables(resolvedPrompt.version.variables_schema, request.body.variables);
        const renderedSystemPrompt = renderTemplate(resolvedPrompt.version.system_prompt, variables);
        const renderedUserPrompt = renderTemplate(resolvedPrompt.version.user_template, variables);
        const providerName = resolvedPrompt.version.model_config.target.provider;
        const planningInput = {
          intent: "published",
          provider: providerName,
          promptSlug: resolvedPrompt.version.slug,
          systemPrompt: renderedSystemPrompt,
          userPrompt: renderedUserPrompt,
          model: resolvedPrompt.version.model_config.model
        } as const;
        const planning = resolveExecutionPlan({
          ...planningInput,
          ...(typeof resolvedPrompt.version.model_config.temperature === "number"
            ? { temperature: resolvedPrompt.version.model_config.temperature }
            : {}),
          ...(typeof resolvedPrompt.version.model_config.max_tokens === "number"
            ? { maxTokens: resolvedPrompt.version.model_config.max_tokens }
            : {}),
          ...(resolvedPrompt.version.output_schema
            ? { outputSchema: resolvedPrompt.version.output_schema }
            : {})
        });

        if (!planning.ok) {
          throw capabilityIssueToRuntimeError(
            planning.issues[0] ?? {
              code: "PROMPT_CONFIGURATION_ERROR",
              message: "Prompt configuration is invalid for the selected provider/model."
            }
          );
        }

        const provider = options.providerRegistry.get(providerName);

        if (!provider) {
          throw new RuntimeRouteError(
            "PROVIDER_NOT_SUPPORTED",
            `Provider "${providerName}" is not available in this runtime.`,
            501
          );
        }
        const execution = await provider.execute(planning.plan.request);

        const normalizedOutput = resolvedPrompt.version.output_schema
          ? {
              json: ensureValidStructuredOutput(
                resolvedPrompt.version.output_schema,
                normalizeStructuredOutput(execution.output)
              )
            }
          : {
              text: execution.output.kind === "text" ? execution.output.text : JSON.stringify(execution.output.json)
            };

        return reply.send({
          prompt: {
            slug: resolvedPrompt.version.slug,
            version: resolvedPrompt.version.version
          },
          provider: execution.provider,
          model: execution.model,
          output: normalizedOutput,
          usage: {
            input_tokens: execution.usage.inputTokens,
            output_tokens: execution.usage.outputTokens,
            total_tokens: execution.usage.totalTokens
          },
          latency_ms: Math.round(performance.now() - startedAt)
        });
      } catch (error) {
        if (error instanceof RuntimeRouteError) {
          return respondWithRuntimeError(reply, error);
        }

        if (error instanceof ProviderConfigurationError) {
          return respondWithRuntimeError(
            reply,
            new RuntimeRouteError("PROVIDER_CONFIGURATION_ERROR", error.message, 500)
          );
        }

        if (error instanceof ProviderRequestError || error instanceof ProviderResponseFormatError) {
          return respondWithRuntimeError(
            reply,
            new RuntimeRouteError("PROVIDER_EXECUTION_ERROR", error.message, 502)
          );
        }

        request.log.error(error);

        const message = error instanceof Error ? error.message : "Unknown runtime error.";
        return respondWithRuntimeError(reply, new RuntimeRouteError("RUNTIME_ERROR", message, 500));
      }
    }
  );
}
