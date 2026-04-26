import type {
  LoadedProject,
  LoadedPrompt,
  PromptDraft,
  PromptVersion,
  TembricProjectConfig
} from "@tembric/project-spec";

export interface PromptSummaryView {
  slug: string;
  name: string;
  published_version: number;
  labels: Record<string, number>;
  latest_version: number;
  version_count: number;
  provider: string;
  model: string;
}

export interface ProjectView {
  root_path: string;
  config: TembricProjectConfig;
  prompts: PromptSummaryView[];
}

export interface PromptDetailView {
  slug: string;
  published_version: number;
  labels: Record<string, number>;
  versions: PromptVersion[];
}

export function createPromptVersionId(slug: string, version: number): string {
  return `${slug}@v${version}`;
}

export function getPromptVersions(prompt: LoadedPrompt): PromptVersion[] {
  return [...prompt.versions.values()].sort((left, right) => right.version - left.version);
}

export function getPromptReleaseLabels(prompt: LoadedPrompt): Record<string, number> {
  return {
    ...(prompt.release.labels ?? {}),
    production: prompt.release.published_version
  };
}

export function getNextPromptVersionNumber(prompt: LoadedPrompt | undefined): number {
  if (!prompt) {
    return 1;
  }

  return Math.max(...prompt.versions.keys()) + 1;
}

export function createVersionFromDraft(draft: PromptDraft, version: number): PromptVersion {
  return {
    ...draft,
    id: createPromptVersionId(draft.slug, version),
    version
  };
}

export function serializePrompt(prompt: LoadedPrompt): PromptDetailView {
  return {
    slug: prompt.slug,
    published_version: prompt.release.published_version,
    labels: getPromptReleaseLabels(prompt),
    versions: getPromptVersions(prompt)
  };
}

export function serializeProject(project: LoadedProject): ProjectView {
  const prompts = [...project.prompts.values()]
    .map((prompt) => {
      const versions = getPromptVersions(prompt);
      const latestVersion = versions[0];
      const publishedVersion = prompt.versions.get(prompt.release.published_version);

      return {
        slug: prompt.slug,
        name: publishedVersion?.name ?? latestVersion?.name ?? prompt.slug,
        published_version: prompt.release.published_version,
        labels: getPromptReleaseLabels(prompt),
        latest_version: latestVersion?.version ?? prompt.release.published_version,
        version_count: versions.length,
        provider: publishedVersion?.model_config.target.provider ?? latestVersion?.model_config.target.provider ?? "unknown",
        model: publishedVersion?.model_config.model ?? latestVersion?.model_config.model ?? "unknown"
      };
    })
    .sort((left, right) => left.slug.localeCompare(right.slug));

  return {
    root_path: project.rootPath,
    config: project.config,
    prompts
  };
}
