export type ProviderName = "openai" | "anthropic" | "google" | "xai";

export interface PromptTarget {
  kind: "direct";
  provider: ProviderName;
}

export interface PromptModelConfig {
  target: PromptTarget;
  model: string;
  temperature?: number;
  max_tokens?: number;
}

export interface PromptVersion {
  id: string;
  slug: string;
  version: number;
  name: string;
  system_prompt: string;
  user_template: string;
  variables_schema: Record<string, unknown>;
  model_config: PromptModelConfig;
  output_schema: Record<string, unknown> | null;
}
