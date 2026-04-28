import { describe, expect, it } from "vitest";

import { OpenAIAdapter } from "../src/openai.js";

describe("OpenAIAdapter", () => {
  it("sends reasoning effort when provided by the execution plan", async () => {
    let capturedRequestBody: Record<string, unknown> | undefined;

    const adapter = new OpenAIAdapter({
      apiKey: "test-key",
      fetchImplementation: async (_url, init) => {
        capturedRequestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        return new Response(
          JSON.stringify({
            status: "completed",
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
              input_tokens: 10,
              output_tokens: 10,
              total_tokens: 20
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
      model: "gpt-5-mini",
      maxTokens: 400,
      reasoningEffort: "low",
      responseFormat: {
        type: "text"
      }
    });

    expect(result.output).toEqual({
      kind: "text",
      text: "Users are confused by the onboarding flow."
    });
    expect(result.usage).toEqual({
      inputTokens: 10,
      outputTokens: 10,
      totalTokens: 20
    });
    expect(capturedRequestBody).toMatchObject({
      model: "gpt-5-mini",
      max_output_tokens: 400,
      reasoning: {
        effort: "low"
      }
    });
  });

  it("includes the incomplete reason in provider errors", async () => {
    const adapter = new OpenAIAdapter({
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
        model: "gpt-5-mini",
        responseFormat: {
          type: "text"
        }
      })
    ).rejects.toThrow(
      "OpenAI response did not complete successfully. Status: incomplete. Incomplete reason: max_output_tokens."
    );
  });

  it("uses null usage values when OpenAI omits usage metadata", async () => {
    const adapter = new OpenAIAdapter({
      apiKey: "test-key",
      fetchImplementation: async () =>
        new Response(
          JSON.stringify({
            status: "completed",
            output: [
              {
                type: "message",
                role: "assistant",
                content: [
                  {
                    type: "output_text",
                    text: "Output without usage."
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
        )
    });

    const result = await adapter.execute({
      promptSlug: "summarize-feedback",
      systemPrompt: "You are a concise product analyst.",
      userPrompt: "Summarize the feedback.",
      model: "gpt-5-mini",
      responseFormat: {
        type: "text"
      }
    });

    expect(result.usage).toEqual({
      inputTokens: null,
      outputTokens: null,
      totalTokens: null
    });
  });
});
