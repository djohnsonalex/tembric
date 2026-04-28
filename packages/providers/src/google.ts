import { ProviderConfigurationError, ProviderRequestError, ProviderResponseFormatError } from "./errors.js";
import type { ExecutePromptInput, ExecutePromptResult, ProviderAdapter, PromptUsage } from "./types.js";

interface GoogleUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

interface GooglePart {
  text?: string;
}

interface GoogleCandidate {
  content?: {
    parts?: GooglePart[];
  };
  finishReason?: string;
}

interface GoogleGenerateContentBody {
  candidates?: GoogleCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
  usageMetadata?: GoogleUsageMetadata;
  error?: {
    message?: string;
  };
}

export interface GoogleAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImplementation?: typeof fetch;
}

function normalizeUsage(usage: GoogleUsageMetadata | undefined): PromptUsage {
  return {
    inputTokens: usage?.promptTokenCount ?? null,
    outputTokens: usage?.candidatesTokenCount ?? null,
    totalTokens: usage?.totalTokenCount ?? null
  };
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
    throw new ProviderResponseFormatError(`Google returned invalid JSON output: ${message}`);
  }
}

function ensureSuccessfulCandidate(response: GoogleGenerateContentBody): GoogleCandidate {
  const blockReason = response.promptFeedback?.blockReason;

  if (blockReason) {
    throw new ProviderResponseFormatError(`Google blocked the prompt. Block reason: ${blockReason}.`);
  }

  const candidate = response.candidates?.[0];

  if (!candidate) {
    throw new ProviderResponseFormatError("Google response did not contain a candidate.");
  }

  if (candidate.finishReason && candidate.finishReason !== "STOP") {
    throw new ProviderResponseFormatError(
      `Google response did not finish successfully. Finish reason: ${candidate.finishReason}.`
    );
  }

  return candidate;
}

function extractOutputText(candidate: GoogleCandidate): string {
  const chunks = (candidate.content?.parts ?? [])
    .filter((part) => typeof part.text === "string")
    .map((part) => part.text as string);

  if (chunks.length === 0) {
    throw new ProviderResponseFormatError("Google response did not contain any text output.");
  }

  return chunks.join("");
}

export class GoogleAdapter implements ProviderAdapter {
  readonly provider = "google";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly fetchImplementation: typeof fetch;

  constructor(options: GoogleAdapterOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.GOOGLE_API_KEY;
    this.baseUrl = options.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    this.fetchImplementation = options.fetchImplementation ?? fetch;
  }

  async execute(input: ExecutePromptInput): Promise<ExecutePromptResult> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError("GOOGLE_API_KEY is required to execute Google-backed prompts.");
    }

    const generationConfig: Record<string, unknown> = {};

    if (typeof input.temperature === "number") {
      generationConfig.temperature = input.temperature;
    }

    if (typeof input.maxTokens === "number") {
      generationConfig.maxOutputTokens = input.maxTokens;
    }

    if (input.responseFormat.type === "json_schema") {
      generationConfig.responseMimeType = "application/json";
      generationConfig.responseJsonSchema = input.responseFormat.schema;
    } else if (input.responseFormat.type === "best_effort_json") {
      generationConfig.responseMimeType = "application/json";
    }

    const requestBody: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: input.userPrompt
            }
          ]
        }
      ]
    };

    if (input.systemPrompt) {
      requestBody.system_instruction = {
        parts: [
          {
            text: input.systemPrompt
          }
        ]
      };
    }

    if (Object.keys(generationConfig).length > 0) {
      requestBody.generationConfig = generationConfig;
    }

    const response = await this.fetchImplementation(
      `${this.baseUrl}/models/${encodeURIComponent(input.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey
        },
        body: JSON.stringify(requestBody)
      }
    );

    const responseBody = (await response.json()) as GoogleGenerateContentBody;

    if (!response.ok) {
      const message =
        responseBody.error?.message ?? `Google request failed with status ${response.status}.`;
      throw new ProviderRequestError(message);
    }

    const candidate = ensureSuccessfulCandidate(responseBody);
    const outputText = extractOutputText(candidate);
    const output = input.responseFormat.type === "text"
      ? {
          kind: "text" as const,
          text: outputText
        }
      : {
          kind: "json" as const,
          json: safeParseJson(outputText)
        };

    return {
      output,
      provider: this.provider,
      model: input.model,
      usage: normalizeUsage(responseBody.usageMetadata),
      raw: responseBody
    };
  }
}
