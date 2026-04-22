import { afterAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

import { createProviderRegistry, type ProviderAdapter } from "@tembric/providers";
import { createApp } from "../src/app.js";

describe("runtime app", () => {
  const fakeProvider: ProviderAdapter = {
    provider: "openai",
    async execute(input) {
      if (input.outputSchema) {
        return {
          output: {
            kind: "json",
            json: {
              category: "billing",
              priority: "high"
            }
          },
          provider: "openai",
          model: input.model,
          usage: {
            inputTokens: 120,
            outputTokens: 24,
            totalTokens: 144
          },
          raw: null
        };
      }

      return {
        output: {
          kind: "text",
          text: "Users are confused by the onboarding flow."
        },
        provider: "openai",
        model: input.model,
        usage: {
          inputTokens: 120,
          outputTokens: 24,
          totalTokens: 144
        },
        raw: null
      };
    }
  };

  const app = createApp({
    projectRoot: fileURLToPath(new URL("../../../examples/starter-project", import.meta.url)),
    providerRegistry: createProviderRegistry([fakeProvider])
  });

  afterAll(async () => {
    await app.close();
  });

  it("responds to GET /health", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it("executes a published text prompt from the starter project fixture", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/summarize-feedback/run",
      payload: {
        variables: {
          feedback_text: "Users are confused by onboarding."
        }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prompt: {
        slug: "summarize-feedback",
        version: 1
      },
      provider: "openai",
      model: "gpt-5-mini",
      output: {
        text: "Users are confused by the onboarding flow."
      },
      usage: {
        input_tokens: 120,
        output_tokens: 24,
        total_tokens: 144
      }
    });
  });

  it("returns a validation error when required variables are missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/summarize-feedback/run",
      payload: {
        variables: {}
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: {
        code: "INVALID_VARIABLES",
        message: 'Prompt variables are invalid. / must have required property \'feedback_text\''
      }
    });
  });

  it("executes a published structured-output prompt from the starter project fixture", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/classify-ticket/run",
      payload: {
        variables: {
          ticket_text: "Customer says they were double charged and needs a refund."
        }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prompt: {
        slug: "classify-ticket",
        version: 1
      },
      provider: "openai",
      model: "gpt-5-mini",
      output: {
        json: {
          category: "billing",
          priority: "high"
        }
      }
    });
  });

  it("returns 404 for an unknown prompt slug", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/missing-prompt/run",
      payload: {
        variables: {}
      }
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: "PROMPT_NOT_FOUND",
        message: 'Prompt "missing-prompt" was not found in project "starter-project".'
      }
    });
  });
});
