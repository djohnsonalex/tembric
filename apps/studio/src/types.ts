export type ProviderName = "openai" | "anthropic" | "google" | "xai";

export interface PromptDraft {
  slug: string;
  name: string;
  system_prompt: string;
  user_template: string;
  variables_schema: Record<string, unknown>;
  model_config: {
    target: {
      kind: "direct";
      provider: ProviderName;
    };
    model: string;
    temperature?: number;
    max_tokens?: number;
  };
  output_schema: Record<string, unknown> | null;
}

export interface PromptVersion extends PromptDraft {
  id: string;
  version: number;
}

export interface PromptSummary {
  slug: string;
  name: string;
  published_version: number;
  latest_version: number;
  version_count: number;
  provider: string;
  model: string;
}

export interface ProjectView {
  root_path: string;
  config: {
    project_name: string;
    project_id: string;
    format_version: number;
    remote_runtime_url?: string;
  };
  prompts: PromptSummary[];
}

export interface StudioStatus {
  current_project_root: string | null;
  starter_project_root: string;
  default_projects_directory: string;
  runtime_url: string;
}

export interface PromptDetail {
  slug: string;
  published_version: number;
  versions: PromptVersion[];
}

export interface RuntimeStatus {
  runtime_url: string;
  current_project_root: string | null;
  healthy: boolean;
  synced: boolean;
  provider_keys: Array<{
    provider: string;
    env_var: string;
    configured: boolean;
  }>;
  error: string | null;
}

export interface RuntimeBundleSummary {
  bundle_id: string;
  created_at: string;
  activated_at: string | null;
  project_id: string;
  project_name: string;
  prompt_count: number;
  prompts: Array<{
    slug: string;
    published_version: number;
    labels: Record<string, number>;
  }>;
}

export interface RuntimeDeployResponse {
  ok: boolean;
  bundle: RuntimeBundleSummary;
}

export interface RemoteDeployStatus {
  ok: boolean;
  active_source: "project" | "bundle";
  project_root: string | null;
  bundle_path: string | null;
  bundle: RuntimeBundleSummary | null;
}

export interface PlaygroundResult {
  prompt: {
    slug: string;
    version?: number;
  };
  provider: string;
  model: string;
  output:
    | {
        text: string;
      }
    | {
        json: unknown;
      };
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  };
  latency_ms: number;
  issues?: Array<{
    code: string;
    severity: "warning" | "error";
    message: string;
  }>;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}
