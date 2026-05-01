import { ProviderConfigurationError, ProviderRequestError, ProviderResponseFormatError } from "./errors.js";
import type { ExecutePromptInput, ExecutePromptResult, ProviderAdapter, PromptUsage } from "./types.js";

interface AnthropicUsage {
  input_tokens?: number;
  output_tokens?: number;
}

interface AnthropicContentBlock {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
}

interface AnthropicMessageBody {
  model?: string;
  content?: AnthropicContentBlock[];
  stop_reason?: string;
  usage?: AnthropicUsage;
  error?: {
    message?: string;
    type?: string;
  };
}

export interface AnthropicAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImplementation?: typeof fetch;
}

const defaultMaxTokens = 1024;
const outputToolName = "tembric_output";

function normalizeUsage(usage: AnthropicUsage | undefined): PromptUsage {
  const inputTokens = usage?.input_tokens ?? null;
  const outputTokens = usage?.output_tokens ?? null;

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens === null || outputTokens === null ? null : inputTokens + outputTokens
  };
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
    throw new ProviderResponseFormatError(`Anthropic returned invalid JSON output: ${message}`);
  }
}

function extractTextOutput(response: AnthropicMessageBody): string {
  const chunks = (response.content ?? [])
    .filter((contentBlock) => contentBlock.type === "text" && typeof contentBlock.text === "string")
    .map((contentBlock) => contentBlock.text as string);

  if (chunks.length === 0) {
    throw new ProviderResponseFormatError("Anthropic response did not contain any assistant text output.");
  }

  return chunks.join("");
}

function extractToolOutput(response: AnthropicMessageBody): unknown {
  const toolUseBlock = (response.content ?? []).find(
    (contentBlock) => contentBlock.type === "tool_use" && contentBlock.name === outputToolName
  );

  if (!toolUseBlock) {
    throw new ProviderResponseFormatError("Anthropic response did not contain the expected structured output tool call.");
  }

  return toolUseBlock.input;
}

function ensureSuccessfulStopReason(response: AnthropicMessageBody, expectsToolUse: boolean): void {
  switch (response.stop_reason) {
    case "end_turn":
    case "stop_sequence":
      if (!expectsToolUse) {
        return;
      }
      break;
    case "tool_use":
      if (expectsToolUse) {
        return;
      }
      break;
    case "max_tokens":
      throw new ProviderResponseFormatError("Anthropic response was truncated because it reached max_tokens.");
    case "refusal":
      throw new ProviderResponseFormatError("Anthropic returned a refusal.");
    case "pause_turn":
      throw new ProviderResponseFormatError("Anthropic paused the turn instead of returning a final response.");
  }

  throw new ProviderResponseFormatError(
    `Anthropic response stopped unexpectedly. Stop reason: ${response.stop_reason ?? "unknown"}.`
  );
}

export class AnthropicAdapter implements ProviderAdapter {
  readonly provider = "anthropic";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly fetchImplementation: typeof fetch;

  constructor(options: AnthropicAdapterOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
    this.baseUrl = options.baseUrl ?? "https://api.anthropic.com/v1";
    this.fetchImplementation = options.fetchImplementation ?? fetch;
  }

  async execute(input: ExecutePromptInput): Promise<ExecutePromptResult> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError("ANTHROPIC_API_KEY is required to execute Anthropic-backed prompts.");
    }

    const structuredOutputSchema = input.responseFormat.type === "json_schema"
      ? input.responseFormat.schema
      : undefined;
    const requestBody: Record<string, unknown> = {
      model: input.model,
      max_tokens: input.maxTokens ?? defaultMaxTokens,
      messages: [
        {
          role: "user",
          content: input.userPrompt
        }
      ]
    };

    if (input.systemPrompt) {
      requestBody.system = input.systemPrompt;
    }

    if (typeof input.temperature === "number") {
      requestBody.temperature = input.temperature;
    }

    if (structuredOutputSchema) {
      requestBody.tools = [
        {
          name: outputToolName,
          description: "Return the final Tembric structured output.",
          input_schema: structuredOutputSchema
        }
      ];
      requestBody.tool_choice = {
        type: "tool",
        name: outputToolName
      };
    }

    const response = await this.fetchImplementation(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "x-api-key": this.apiKey
      },
      body: JSON.stringify(requestBody)
    });

    const responseBody = (await response.json()) as AnthropicMessageBody;

    if (!response.ok) {
      const errorType = responseBody.error?.type ? ` (${responseBody.error.type})` : "";
      const errorMessage = responseBody.error?.message ? `: ${responseBody.error.message}` : ".";
      const message = `Anthropic request failed with status ${response.status}${errorType}${errorMessage}`;
      throw new ProviderRequestError(message);
    }

    ensureSuccessfulStopReason(responseBody, Boolean(structuredOutputSchema));

    const output = input.responseFormat.type === "text"
      ? {
          kind: "text" as const,
          text: extractTextOutput(responseBody)
        }
      : {
          kind: "json" as const,
          json: structuredOutputSchema
            ? extractToolOutput(responseBody)
            : safeParseJson(extractTextOutput(responseBody))
        };

    return {
      output,
      provider: this.provider,
      model: responseBody.model ?? input.model,
      usage: normalizeUsage(responseBody.usage),
      raw: responseBody
    };
  }
}
