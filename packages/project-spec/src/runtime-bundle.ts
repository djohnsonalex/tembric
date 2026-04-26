import { createHash } from "node:crypto";

import type { TembricProjectConfig } from "./config.js";
import type { LoadedProject, LoadedPrompt } from "./project.js";
import type { PromptRelease } from "./release.js";
import type { PromptVersion } from "./prompt-version.js";
import { validateRuntimeBundle } from "./validators.js";

export interface BundledPrompt {
  slug: string;
  published_version: number;
  labels: Record<string, number>;
  versions: PromptVersion[];
}

export interface RuntimeBundle {
  bundle_version: 1;
  bundle_id: string;
  created_at: string;
  project: Pick<TembricProjectConfig, "project_name" | "project_id" | "format_version">;
  prompts: BundledPrompt[];
}

export interface BuildRuntimeBundleOptions {
  createdAt?: Date;
}

type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

function sortObjectKeys(value: unknown): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeys(item));
  }

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, sortObjectKeys(item)] as const);

    return Object.fromEntries(entries);
  }

  return null;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortObjectKeys(value));
}

function createBundleId(bundleWithoutId: Omit<RuntimeBundle, "bundle_id" | "created_at">): string {
  return createHash("sha256")
    .update(stableStringify(bundleWithoutId))
    .digest("hex");
}

function getBundleLabels(release: PromptRelease): Record<string, number> {
  return {
    ...(release.labels ?? {}),
    production: release.published_version
  };
}

function getSortedVersions(prompt: LoadedPrompt): PromptVersion[] {
  return [...prompt.versions.values()].sort((left, right) => left.version - right.version);
}

function createValidationError(errors: string[]): Error {
  return new Error(`Runtime bundle is invalid. ${errors.join("; ")}`);
}

export function buildRuntimeBundle(
  project: LoadedProject,
  options: BuildRuntimeBundleOptions = {}
): RuntimeBundle {
  const bundleWithoutId: Omit<RuntimeBundle, "bundle_id"> = {
    bundle_version: 1,
    created_at: (options.createdAt ?? new Date()).toISOString(),
    project: {
      project_name: project.config.project_name,
      project_id: project.config.project_id,
      format_version: 1
    },
    prompts: [...project.prompts.values()]
      .sort((left, right) => left.slug.localeCompare(right.slug))
      .map((prompt) => ({
        slug: prompt.slug,
        published_version: prompt.release.published_version,
        labels: getBundleLabels(prompt.release),
        versions: getSortedVersions(prompt)
      }))
  };
  const bundle: RuntimeBundle = {
    ...bundleWithoutId,
    bundle_id: createBundleId({
      bundle_version: bundleWithoutId.bundle_version,
      project: bundleWithoutId.project,
      prompts: bundleWithoutId.prompts
    })
  };
  const validation = validateRuntimeBundle(bundle);

  if (!validation.ok) {
    throw createValidationError(validation.errors);
  }

  return bundle;
}

export function hydrateRuntimeBundle(bundle: RuntimeBundle): LoadedProject {
  const validation = validateRuntimeBundle(bundle);

  if (!validation.ok) {
    throw createValidationError(validation.errors);
  }

  const prompts = new Map<string, LoadedPrompt>();

  for (const bundledPrompt of bundle.prompts) {
    prompts.set(bundledPrompt.slug, {
      slug: bundledPrompt.slug,
      directoryPath: `bundle:${bundle.bundle_id}/prompts/${bundledPrompt.slug}`,
      release: {
        slug: bundledPrompt.slug,
        published_version: bundledPrompt.published_version,
        labels: bundledPrompt.labels
      },
      versions: new Map(bundledPrompt.versions.map((version) => [version.version, version]))
    });
  }

  return {
    rootPath: `bundle:${bundle.bundle_id}`,
    config: bundle.project,
    prompts
  };
}
