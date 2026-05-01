import { describe, expect, it } from "vitest";

import { AnthropicAdapter } from "../src/anthropic.js";

describe("AnthropicAdapter", () => {
  it("sends Messages API text requests and normalizes text responses", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;
    let capturedHeaders: Headers | undefined;

    const adapter = new AnthropicAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        capturedHeaders = new Headers(init?.headers);

        return new Response(
          JSON.stringify({
            model: "claude-sonnet-4-6",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: "Users are confused by the onboarding flow."
              }
            ],
            usage: {
              input_tokens: 11,
              output_tokens: 7
            }
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json"
            }
          }
        );
      }
    });

    const result = await adapter.execute({
      promptSlug: "summarize-feedback",
      systemPrompt: "You are a concise product analyst.",
      userPrompt: "Summarize the feedback.",
      model: "claude-sonnet-4-6",
      maxTokens: 400,
      temperature: 0.4,
      responseFormat: {
        type: "text"
      }
    });

    expect(capturedHeaders?.get("x-api-key")).toBe("test-key");
    expect(capturedHeaders?.get("anthropic-version")).toBe("2023-06-01");
    expect(capturedRequestBody).toMatchObject({
      model: "claude-sonnet-4-6",
      max_tokens: 400,
      system: "You are a concise product analyst.",
      temperature: 0.4,
      messages: [
        {
          role: "user",
          content: "Summarize the feedback."
        }
      ]
    });
    expect(result.output).toEqual({
      kind: "text",
      text: "Users are confused by the onboarding flow."
    });
    expect(result.usage).toEqual({
      inputTokens: 11,
      outputTokens: 7,
      totalTokens: 18
    });
  });

  it("uses forced tool output for structured responses", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;

    const adapter = new AnthropicAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return new Response(
          JSON.stringify({
            model: "claude-sonnet-4-6",
            stop_reason: "tool_use",
            content: [
              {
                type: "tool_use",
                id: "toolu_123",
                name: "tembric_output",
                input: {
                  category: "billing",
                  priority: "high"
                }
              }
            ],
            usage: {
              input_tokens: 22,
              output_tokens: 12
            }
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json"
            }
          }
        );
      }
    });

    const schema = {
      type: "object",
      properties: {
        category: { type: "string" },
        priority: { type: "string" }
      },
      required: ["category", "priority"],
      additionalProperties: false
    };
    const result = await adapter.execute({
      promptSlug: "classify-ticket",
      systemPrompt: "You classify tickets.",
      userPrompt: "Classify this ticket.",
      model: "claude-sonnet-4-6",
      responseFormat: {
        type: "json_schema",
        schema
      }
    });

    expect(capturedRequestBody).toMatchObject({
      tools: [
        {
          name: "tembric_output",
          input_schema: schema
        }
      ],
      tool_choice: {
        type: "tool",
        name: "tembric_output"
      }
    });
    expect(result.output).toEqual({
      kind: "json",
      json: {
        category: "billing",
        priority: "high"
      }
    });
  });

  it("rejects max_tokens truncation", async () => {
    const adapter = new AnthropicAdapter({
      apiKey: "test-key",
      fetchImplementation: async () =>
        new Response(
          JSON.stringify({
            stop_reason: "max_tokens",
            content: []
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json"
            }
          }
        )
    });

    await expect(
      adapter.execute({
        promptSlug: "summarize-feedback",
        systemPrompt: "You are a concise product analyst.",
        userPrompt: "Summarize the feedback.",
        model: "claude-sonnet-4-6",
        responseFormat: {
          type: "text"
        }
      })
    ).rejects.toThrow("Anthropic response was truncated because it reached max_tokens.");
  });

  it("includes status and Anthropic error type for failed requests", async () => {
    const adapter = new AnthropicAdapter({
      apiKey: "test-key",
      fetchImplementation: async () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: {
              type: "not_found_error",
              message: "model: claude-sonnet-4-20250514"
            }
          }),
          {
            status: 404,
            headers: {
              "Content-Type": "application/json"
            }
          }
        )
    });

    await expect(
      adapter.execute({
        promptSlug: "summarize-feedback",
        systemPrompt: "You are a concise product analyst.",
        userPrompt: "Summarize the feedback.",
        model: "claude-sonnet-4-20250514",
        responseFormat: {
          type: "text"
        }
      })
    ).rejects.toThrow(
      "Anthropic request failed with status 404 (not_found_error): model: claude-sonnet-4-20250514"
    );
  });
});
