import { describe, expect, it } from "vitest";

import { XaiAdapter } from "../src/xai.js";

describe("XaiAdapter", () => {
  it("sends Responses API text requests and normalizes responses", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;
    let capturedHeaders: Headers | undefined;

    const adapter = new XaiAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        capturedHeaders = new Headers(init?.headers);

        return new Response(
          JSON.stringify({
            status: "completed",
            model: "grok-4",
            output: [
              {
                type: "message",
                role: "assistant",
                content: [
                  {
                    type: "output_text",
                    text: "Users are confused by the onboarding flow."
                  }
                ]
              }
            ],
            usage: {
              input_tokens: 9,
              output_tokens: 6,
              total_tokens: 15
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
      model: "grok-4",
      maxTokens: 400,
      temperature: 0.4,
      responseFormat: {
        type: "text"
      }
    });

    expect(capturedHeaders?.get("authorization")).toBe("Bearer test-key");
    expect(capturedRequestBody).toMatchObject({
      model: "grok-4",
      max_output_tokens: 400,
      temperature: 0.4,
      store: false,
      input: [
        {
          role: "system",
          content: "You are a concise product analyst."
        },
        {
          role: "user",
          content: "Summarize the feedback."
        }
      ],
      text: {
        format: {
          type: "text"
        }
      }
    });
    expect(result.output).toEqual({
      kind: "text",
      text: "Users are confused by the onboarding flow."
    });
    expect(result.usage).toEqual({
      inputTokens: 9,
      outputTokens: 6,
      totalTokens: 15
    });
  });

  it("sends json_schema text format for structured output", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;

    const adapter = new XaiAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return new Response(
          JSON.stringify({
            status: "completed",
            model: "grok-4",
            output: [
              {
                type: "message",
                role: "assistant",
                content: [
                  {
                    type: "output_text",
                    text: "{\"category\":\"billing\",\"priority\":\"high\"}"
                  }
                ]
              }
            ]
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
      model: "grok-4",
      responseFormat: {
        type: "json_schema",
        schema
      }
    });

    expect(capturedRequestBody).toMatchObject({
      text: {
        format: {
          type: "json_schema",
          name: "classify-ticket_output",
          schema,
          strict: true
        }
      }
    });
    expect(result.output).toEqual({
      kind: "json",
      json: {
        category: "billing",
        priority: "high"
      }
    });
    expect(result.usage).toEqual({
      inputTokens: null,
      outputTokens: null,
      totalTokens: null
    });
  });

  it("includes incomplete reasons in provider errors", async () => {
    const adapter = new XaiAdapter({
      apiKey: "test-key",
      fetchImplementation: async () =>
        new Response(
          JSON.stringify({
            status: "incomplete",
            incomplete_details: {
              reason: "max_output_tokens"
            },
            output: []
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
        model: "grok-4",
        responseFormat: {
          type: "text"
        }
      })
    ).rejects.toThrow(
      "xAI response did not complete successfully. Status: incomplete. Incomplete reason: max_output_tokens."
    );
  });
});
