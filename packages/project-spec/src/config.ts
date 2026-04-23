export const TEMBRIC_CONFIG_FILENAME = "tembric.config.json" as const;

export interface TembricProjectConfig {
  project_name: string;
  project_id: string;
  format_version: number;
  remote_runtime_url?: string;
}
