import type { PromptRelease } from "@tembric/project-spec";

export function buildPromptVersionId(slug: string, version: number): string {
  return `${slug}@v${version}`;
}

export function getPublishedVersionNumber(release: PromptRelease): number {
  return release.published_version;
}
