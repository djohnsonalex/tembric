import { describe, expect, it } from "vitest";

import { GoogleAdapter } from "../src/google.js";

describe("GoogleAdapter", () => {
  it("sends generateContent text requests and normalizes responses", async () => {
    let capturedUrl: string | undefined;
    let capturedRequestBody: Record<string, unknown> | undefined;
    let capturedHeaders: Headers | undefined;

    const adapter = new GoogleAdapter({
      apiKey: "test-key",
      fetchImplementation: async (url, init) => {
        capturedUrl = String(url);
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        capturedHeaders = new Headers(init?.headers);

        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: "Users are confused by the onboarding flow."
                    }
                  ]
                }
              }
            ],
            usageMetadata: {
              promptTokenCount: 12,
              candidatesTokenCount: 8,
              totalTokenCount: 20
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
      model: "gemini-2.5-flash",
      maxTokens: 400,
      temperature: 0.4,
      responseFormat: {
        type: "text"
      }
    });

    expect(capturedUrl).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(capturedHeaders?.get("x-goog-api-key")).toBe("test-key");
    expect(capturedRequestBody).toMatchObject({
      system_instruction: {
        parts: [
          {
            text: "You are a concise product analyst."
          }
        ]
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Summarize the feedback."
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 400
      }
    });
    expect(result.output).toEqual({
      kind: "text",
      text: "Users are confused by the onboarding flow."
    });
    expect(result.usage).toEqual({
      inputTokens: 12,
      outputTokens: 8,
      totalTokens: 20
    });
  });

  it("sends responseJsonSchema for structured output", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;

    const adapter = new GoogleAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: "{\"category\":\"billing\",\"priority\":\"high\"}"
                    }
                  ]
                }
              }
            ],
            usageMetadata: {}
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
      model: "gemini-2.5-flash",
      responseFormat: {
        type: "json_schema",
        schema
      }
    });

    expect(capturedRequestBody).toMatchObject({
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema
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

  it("rejects blocked prompts", async () => {
    const adapter = new GoogleAdapter({
      apiKey: "test-key",
      fetchImplementation: async () =>
        new Response(
          JSON.stringify({
            promptFeedback: {
              blockReason: "SAFETY"
            }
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
        model: "gemini-2.5-flash",
        responseFormat: {
          type: "text"
        }
      })
    ).rejects.toThrow("Google blocked the prompt. Block reason: SAFETY.");
  });
});
