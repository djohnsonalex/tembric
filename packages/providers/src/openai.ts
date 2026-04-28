import { ProviderConfigurationError, ProviderRequestError, ProviderResponseFormatError } from "./errors.js";
import type { ExecutePromptInput, ExecutePromptResult, ProviderAdapter, PromptUsage } from "./types.js";

interface OpenAIResponseUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

interface OpenAIResponseContent {
  type?: string;
  text?: string;
  refusal?: string;
}

interface OpenAIResponseOutputItem {
  type?: string;
  role?: string;
  content?: OpenAIResponseContent[];
}

interface OpenAIResponseBody {
  model?: string;
  output?: OpenAIResponseOutputItem[];
  status?: string;
  incomplete_details?: {
    reason?: string;
  };
  usage?: OpenAIResponseUsage;
  error?: {
    message?: string;
  };
}

export interface OpenAIAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImplementation?: typeof fetch;
}

function normalizeUsage(usage: OpenAIResponseUsage | undefined): PromptUsage {
  return {
    inputTokens: usage?.input_tokens ?? null,
    outputTokens: usage?.output_tokens ?? null,
    totalTokens: usage?.total_tokens ?? null
  };
}

function extractOutputText(response: OpenAIResponseBody): string {
  if (response.status && response.status !== "completed") {
    const reason = response.incomplete_details?.reason
      ? ` Incomplete reason: ${response.incomplete_details.reason}.`
      : "";
    throw new ProviderResponseFormatError(
      `OpenAI response did not complete successfully. Status: ${response.status}.${reason}`
    );
  }

  const chunks: string[] = [];

  for (const outputItem of response.output ?? []) {
    if (outputItem.type !== "message" || outputItem.role !== "assistant") {
      continue;
    }

    for (const contentItem of outputItem.content ?? []) {
      if (contentItem.type === "refusal" && typeof contentItem.refusal === "string") {
        throw new ProviderResponseFormatError(`OpenAI returned a refusal: ${contentItem.refusal}`);
      }

      if (contentItem.type === "output_text" && typeof contentItem.text === "string") {
        chunks.push(contentItem.text);
      }
    }
  }

  if (chunks.length === 0) {
    throw new ProviderResponseFormatError("OpenAI response did not contain any assistant text output.");
  }

  return chunks.join("");
}

export class OpenAIAdapter implements ProviderAdapter {
  readonly provider = "openai";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly fetchImplementation: typeof fetch;

  constructor(options: OpenAIAdapterOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
    this.baseUrl = options.baseUrl ?? "https://api.openai.com/v1";
    this.fetchImplementation = options.fetchImplementation ?? fetch;
  }

  async execute(input: ExecutePromptInput): Promise<ExecutePromptResult> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError("OPENAI_API_KEY is required to execute OpenAI-backed prompts.");
    }

    const requestBody: Record<string, unknown> = {
      model: input.model,
      input: [
        {
          role: "developer",
          content: input.systemPrompt
        },
        {
          role: "user",
          content: input.userPrompt
        }
      ]
    };

    if (typeof input.temperature === "number") {
      requestBody.temperature = input.temperature;
    }

    if (typeof input.maxTokens === "number") {
      requestBody.max_output_tokens = input.maxTokens;
    }

    if (input.reasoningEffort) {
      requestBody.reasoning = {
        effort: input.reasoningEffort
      };
    }

    switch (input.responseFormat.type) {
      case "text":
        requestBody.text = {
          format: {
            type: "text"
          }
        };
        break;
      case "json_schema":
        requestBody.text = {
          format: {
            type: "json_schema",
            name: `${input.promptSlug.replace(/[^a-zA-Z0-9_-]/g, "_")}_output`,
            schema: input.responseFormat.schema,
            strict: true
          }
        };
        break;
      case "best_effort_json":
        requestBody.text = {
          format: {
            type: "json_object"
          }
        };
        break;
    }

    const response = await this.fetchImplementation(`${this.baseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });

    const responseBody = (await response.json()) as OpenAIResponseBody;

    if (!response.ok) {
      const message =
        responseBody.error?.message ?? `OpenAI request failed with status ${response.status}.`;
      throw new ProviderRequestError(message);
    }

    const outputText = extractOutputText(responseBody);
    const output = input.responseFormat.type === "text"
      ? {
          kind: "text" as const,
          text: outputText
        }
      : {
          kind: "json" as const,
          json: this.parseStructuredOutput(outputText)
        };

    return {
      output,
      provider: this.provider,
      model: responseBody.model ?? input.model,
      usage: normalizeUsage(responseBody.usage),
      raw: responseBody
    };
  }

  private parseStructuredOutput(outputText: string): unknown {
    try {
      return JSON.parse(outputText) as unknown;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
      throw new ProviderResponseFormatError(`OpenAI returned invalid JSON output: ${message}`);
    }
  }
}
