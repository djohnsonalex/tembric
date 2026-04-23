import type { PromptModelConfig } from "./prompt-version.js";

export interface PromptDraft {
  slug: string;
  name: string;
  system_prompt: string;
  user_template: string;
  variables_schema: Record<string, unknown>;
  model_config: PromptModelConfig;
  output_schema: Record<string, unknown> | null;
}
