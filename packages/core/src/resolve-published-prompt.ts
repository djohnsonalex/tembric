import type { LoadedProject, LoadedPrompt, PromptVersion } from "@tembric/project-spec";

import { getPublishedVersionNumber } from "./published-version.js";

export interface ResolvedPublishedPrompt {
  prompt: LoadedPrompt;
  version: PromptVersion;
}

export function resolvePublishedPrompt(project: LoadedProject, slug: string): ResolvedPublishedPrompt {
  const prompt = project.prompts.get(slug);

  if (!prompt) {
    throw new Error(`Prompt "${slug}" was not found in project "${project.config.project_id}".`);
  }

  const publishedVersion = prompt.versions.get(getPublishedVersionNumber(prompt.release));

  if (!publishedVersion) {
    throw new Error(`Prompt "${slug}" does not have a readable published version on disk.`);
  }

  return {
    prompt,
    version: publishedVersion
  };
}
