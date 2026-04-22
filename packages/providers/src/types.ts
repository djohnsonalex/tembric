export interface ExecutePromptInput {
  promptSlug: string;
  systemPrompt: string;
  userPrompt: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  outputSchema?: Record<string, unknown> | null;
}

export interface PromptUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type PromptExecutionOutput =
  | {
      kind: "text";
      text: string;
    }
  | {
      kind: "json";
      json: unknown;
    };

export interface ExecutePromptResult {
  output: PromptExecutionOutput;
  provider: string;
  model: string;
  usage: PromptUsage;
  raw: unknown;
}

export interface ProviderAdapter {
  readonly provider: string;
  execute(input: ExecutePromptInput): Promise<ExecutePromptResult>;
}

export interface ProviderRegistry {
  get(provider: string): ProviderAdapter | undefined;
}
