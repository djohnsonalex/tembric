import { describe, expect, it } from "vitest";

import { resolveExecutionPlan } from "../src/capabilities.js";

function createPlanInput(overrides: Partial<Parameters<typeof resolveExecutionPlan>[0]> = {}) {
  return {
    intent: "published" as const,
    provider: "openai",
    promptSlug: "test-prompt",
    systemPrompt: "You are a helpful assistant.",
    userPrompt: "Summarize the input.",
    model: "gpt-5-mini",
    maxTokens: 200,
    ...overrides
  };
}

describe("resolveExecutionPlan", () => {
  it("rejects unsupported OpenAI temperature settings at planning time", () => {
    const result = resolveExecutionPlan(
      createPlanInput({
        temperature: 0.4
      })
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      {
        code: "UNSUPPORTED_MODEL_PARAMETER",
        severity: "error",
        message: 'Provider "openai" model "gpt-5-mini" does not support "temperature".'
      }
    ]);
  });

  it("allows unknown text-only models for published execution with warnings", () => {
    const result = resolveExecutionPlan(
      createPlanInput({
        model: "gpt-custom-preview"
      })
    );

    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      {
        code: "UNKNOWN_MODEL",
        severity: "warning",
        message: 'Provider "openai" model "gpt-custom-preview" is not in Tembric\'s capability registry.'
      }
    ]);
  });

  it("blocks unknown models for published structured-output execution", () => {
    const result = resolveExecutionPlan(
      createPlanInput({
        model: "gpt-custom-preview",
        outputSchema: {
          type: "object",
          properties: {
            summary: { type: "string" }
          },
          required: ["summary"],
          additionalProperties: false
        }
      })
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      {
        code: "UNKNOWN_MODEL",
        severity: "error",
        message: 'Provider "openai" model "gpt-custom-preview" is not in Tembric\'s capability registry.'
      }
    ]);
  });

  it("allows unknown models in playground mode with warnings", () => {
    const result = resolveExecutionPlan(
      createPlanInput({
        intent: "playground",
        model: "gpt-custom-preview"
      })
    );

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error("Expected a successful execution plan.");
    }

    expect(result.issues).toEqual([
      {
        code: "UNKNOWN_MODEL",
        severity: "warning",
        message: 'Provider "openai" model "gpt-custom-preview" is not in Tembric\'s capability registry.'
      }
    ]);
    expect(result.plan.request.responseFormat).toEqual({ type: "text" });
  });

  it("applies a low reasoning-effort default for OpenAI GPT-5-family models", () => {
    const result = resolveExecutionPlan(createPlanInput());

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error("Expected a successful execution plan.");
    }

    expect(result.plan.request.reasoningEffort).toBe("low");
  });

  it("uses best-effort JSON fallback in playground mode when native structured output is unavailable", () => {
    const outputSchema = {
      type: "object",
      properties: {
        category: { type: "string" }
      },
      required: ["category"],
      additionalProperties: false
    } satisfies Record<string, unknown>;

    const result = resolveExecutionPlan(
      createPlanInput({
        intent: "playground",
        provider: "anthropic",
        model: "claude-3.5-sonnet",
        outputSchema
      })
    );

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error("Expected a successful execution plan.");
    }

    expect(result.issues).toEqual([
      {
        code: "STRUCTURED_OUTPUT_NOT_SUPPORTED",
        severity: "warning",
        message:
          'Provider "anthropic" model "claude-3.5-sonnet" does not support native structured output required for published prompts.'
      }
    ]);
    expect(result.plan.outputMode).toBe("best_effort_json");
    expect(result.plan.request.systemPrompt).toContain("Return valid JSON only.");
    expect(result.plan.request.responseFormat).toEqual({
      type: "best_effort_json",
      schema: outputSchema
    });
  });

  it("recognizes current Anthropic Haiku 4.5 model ids for structured output", () => {
    const outputSchema = {
      type: "object",
      properties: {
        category: {
          type: "string",
          minLength: 2
        }
      },
      required: ["category"],
      additionalProperties: false
    } satisfies Record<string, unknown>;

    const result = resolveExecutionPlan(
      createPlanInput({
        provider: "anthropic",
        model: "claude-haiku-4-5-20251001",
        outputSchema
      })
    );

    expect(result.ok).toBe(true);

    if (!result.ok || result.plan.request.responseFormat.type !== "json_schema") {
      throw new Error("Expected a JSON schema execution plan.");
    }

    expect(result.issues).toEqual([]);
    expect(result.plan.outputMode).toBe("native_json_schema");
    expect(result.plan.request.responseFormat.schema).toMatchObject({
      properties: {
        category: {
          type: "string"
        }
      }
    });
    expect(
      (result.plan.request.responseFormat.schema.properties as Record<string, Record<string, unknown>>).category
        ?.minLength
    ).toBeUndefined();
  });

  it("adds Gemini property ordering without mutating the canonical schema", () => {
    const outputSchema = {
      type: "object",
      properties: {
        title: { type: "string" },
        tags: {
          type: "array",
          items: { type: "string" }
        }
      },
      required: ["title"],
      additionalProperties: false
    } satisfies Record<string, unknown>;
    const canonicalCopy = structuredClone(outputSchema);

    const result = resolveExecutionPlan(
      createPlanInput({
        provider: "google",
        model: "gemini-2.0-flash",
        outputSchema
      })
    );

    expect(result.ok).toBe(true);

    if (!result.ok || result.plan.request.responseFormat.type !== "json_schema") {
      throw new Error("Expected a JSON schema execution plan.");
    }

    expect(result.plan.request.responseFormat.schema).toMatchObject({
      propertyOrdering: ["title", "tags"]
    });
    expect(outputSchema).toEqual(canonicalCopy);
  });

  it("strips unsupported xAI schema constraints without mutating the canonical schema", () => {
    const outputSchema = {
      type: "object",
      properties: {
        title: {
          type: "string",
          minLength: 2,
          maxLength: 20
        },
        tags: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 3
        }
      },
      required: ["title"],
      additionalProperties: false
    } satisfies Record<string, unknown>;
    const canonicalCopy = structuredClone(outputSchema);

    const result = resolveExecutionPlan(
      createPlanInput({
        provider: "xai",
        model: "grok-4",
        outputSchema
      })
    );

    expect(result.ok).toBe(true);

    if (!result.ok || result.plan.request.responseFormat.type !== "json_schema") {
      throw new Error("Expected a JSON schema execution plan.");
    }

    const transformed = result.plan.request.responseFormat.schema;
    expect(transformed).toMatchObject({
      properties: {
        title: {
          type: "string"
        },
        tags: {
          type: "array",
          items: {
            type: "string"
          }
        }
      }
    });
    expect(
      (transformed.properties as Record<string, Record<string, unknown>>).title?.minLength
    ).toBeUndefined();
    expect(
      (transformed.properties as Record<string, Record<string, unknown>>).tags?.minItems
    ).toBeUndefined();
    expect(outputSchema).toEqual(canonicalCopy);
  });
});
