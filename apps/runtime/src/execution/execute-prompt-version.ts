import { performance } from "node:perf_hooks";

import {
  validateDataAgainstSchema,
  type PromptDraft,
  type PromptVersion
} from "@tembric/project-spec";
import {
  ProviderConfigurationError,
  ProviderRequestError,
  ProviderResponseFormatError,
  resolveExecutionPlan,
  type CapabilityIssue,
  type ExecutionIntent,
  type ProviderRegistry
} from "@tembric/providers";
import { renderTemplate } from "@tembric/core";

import { RuntimeRouteError } from "../errors.js";

type ExecutablePrompt = PromptDraft | PromptVersion;

export interface RuntimeExecutionResponse {
  prompt: {
    slug: string;
    version?: number;
  };
  provider: string;
  model: string;
  output:
    | {
        text: string;
      }
    | {
        json: unknown;
      };
  usage: {
    input_tokens: number | null;
    output_tokens: number | null;
    total_tokens: number | null;
  };
  latency_ms: number;
}

export interface ExecutePromptVersionOptions {
  intent: ExecutionIntent;
  providerRegistry: ProviderRegistry;
}

export interface ExecutePromptVersionResult {
  response: RuntimeExecutionResponse;
  issues: CapabilityIssue[];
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

function getPromptResponseReference(promptVersion: ExecutablePrompt): RuntimeExecutionResponse["prompt"] {
  if ("version" in promptVersion) {
    return {
      slug: promptVersion.slug,
      version: promptVersion.version
    };
  }

  return {
    slug: promptVersion.slug
  };
}

export async function executePromptVersion(
  promptVersion: ExecutablePrompt,
  variables: unknown,
  options: ExecutePromptVersionOptions
): Promise<ExecutePromptVersionResult> {
  const startedAt = performance.now();
  const validatedVariables = ensureValidVariables(promptVersion.variables_schema, variables);
  const renderedSystemPrompt = renderTemplate(promptVersion.system_prompt, validatedVariables);
  const renderedUserPrompt = renderTemplate(promptVersion.user_template, validatedVariables);
  const providerName = promptVersion.model_config.target.provider;
  const planning = resolveExecutionPlan({
    intent: options.intent,
    provider: providerName,
    promptSlug: promptVersion.slug,
    systemPrompt: renderedSystemPrompt,
    userPrompt: renderedUserPrompt,
    model: promptVersion.model_config.model,
    ...(typeof promptVersion.model_config.temperature === "number"
      ? { temperature: promptVersion.model_config.temperature }
      : {}),
    ...(typeof promptVersion.model_config.max_tokens === "number"
      ? { maxTokens: promptVersion.model_config.max_tokens }
      : {}),
    ...(promptVersion.output_schema ? { outputSchema: promptVersion.output_schema } : {})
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
  const output = promptVersion.output_schema
    ? {
        json: ensureValidStructuredOutput(
          promptVersion.output_schema,
          normalizeStructuredOutput(execution.output)
        )
      }
    : {
        text: execution.output.kind === "text"
          ? execution.output.text
          : JSON.stringify(execution.output.json)
      };

  return {
    response: {
      prompt: getPromptResponseReference(promptVersion),
      provider: execution.provider,
      model: execution.model,
      output,
      usage: {
        input_tokens: execution.usage.inputTokens,
        output_tokens: execution.usage.outputTokens,
        total_tokens: execution.usage.totalTokens
      },
      latency_ms: Math.round(performance.now() - startedAt)
    },
    issues: planning.issues
  };
}

export function mapRuntimeExecutionError(error: unknown): RuntimeRouteError {
  if (error instanceof RuntimeRouteError) {
    return error;
  }

  if (error instanceof ProviderConfigurationError) {
    return new RuntimeRouteError("PROVIDER_CONFIGURATION_ERROR", error.message, 500);
  }

  if (error instanceof ProviderRequestError || error instanceof ProviderResponseFormatError) {
    return new RuntimeRouteError("PROVIDER_EXECUTION_ERROR", error.message, 502);
  }

  const message = error instanceof Error ? error.message : "Unknown runtime error.";
  return new RuntimeRouteError("RUNTIME_ERROR", message, 500);
}
