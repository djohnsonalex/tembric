export type ExecutionIntent = "playground" | "published";

export type SupportLevel = "native" | "best_effort" | "unsupported" | "unknown";

export type StructuredOutputMode = "native_json_schema" | "tool_schema" | "best_effort_json" | "none";

export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "none" | "xhigh";

export type CapabilityIssueCode =
  | "UNKNOWN_MODEL"
  | "UNSUPPORTED_MODEL_PARAMETER"
  | "STRUCTURED_OUTPUT_NOT_SUPPORTED"
  | "SCHEMA_NOT_SUPPORTED";

export interface CapabilityIssue {
  code: CapabilityIssueCode;
  severity: "warning" | "error";
  message: string;
}

export type PromptResponseFormat =
  | {
      type: "text";
    }
  | {
      type: "json_schema";
      schema: Record<string, unknown>;
    }
  | {
      type: "best_effort_json";
      schema: Record<string, unknown>;
    };

export interface ExecutePromptInput {
  promptSlug: string;
  systemPrompt: string;
  userPrompt: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: ReasoningEffort;
  responseFormat: PromptResponseFormat;
}

export interface PromptUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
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

export interface ModelCapabilities {
  provider: string;
  model: string;
  known: boolean;
  systemInstruction: SupportLevel;
  temperature: SupportLevel;
  maxOutputTokens: SupportLevel;
  structuredOutput: StructuredOutputMode;
}

export interface ResolveExecutionPlanInput {
  intent: ExecutionIntent;
  provider: string;
  promptSlug: string;
  systemPrompt: string;
  userPrompt: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  outputSchema?: Record<string, unknown>;
}

export interface ExecutionPlan {
  provider: string;
  model: string;
  capabilities: ModelCapabilities;
  request: ExecutePromptInput;
  outputMode: StructuredOutputMode;
  issues: CapabilityIssue[];
}

export type ResolveExecutionPlanResult =
  | {
      ok: true;
      plan: ExecutionPlan;
      issues: CapabilityIssue[];
    }
  | {
      ok: false;
      issues: CapabilityIssue[];
    };

export interface ProviderAdapter {
  readonly provider: string;
  execute(input: ExecutePromptInput): Promise<ExecutePromptResult>;
}

export interface ProviderRegistry {
  get(provider: string): ProviderAdapter | undefined;
}
