export interface PromptRelease {
  slug: string;
  published_version: number;
  labels?: Record<string, number>;
}
