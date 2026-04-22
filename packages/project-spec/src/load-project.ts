import { readFile, readdir } from "node:fs/promises";
import * as path from "node:path";

import { TEMBRIC_CONFIG_FILENAME } from "./config.js";
import type { LoadedProject, LoadedPrompt } from "./project.js";
import type { PromptRelease } from "./release.js";
import type { PromptVersion } from "./prompt-version.js";
import {
  validatePromptReleaseFile,
  validatePromptVersionFile,
  validateTembricProjectConfig
} from "./validators.js";

function createValidationError(message: string, details: string[]): Error {
  return new Error(`${message} ${details.join("; ")}`.trim());
}

async function readJsonFile(filePath: string): Promise<unknown> {
  const raw = await readFile(filePath, "utf8");

  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
    throw new Error(`Failed to parse JSON file at "${filePath}": ${message}`);
  }
}

async function loadPromptVersions(promptDirectoryPath: string, slug: string): Promise<Map<number, PromptVersion>> {
  const versionsDirectoryPath = path.join(promptDirectoryPath, "versions");
  const versionEntries = await readdir(versionsDirectoryPath, { withFileTypes: true });
  const versionFiles = versionEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort();

  if (versionFiles.length === 0) {
    throw new Error(`Prompt "${slug}" does not contain any version files.`);
  }

  const versions = new Map<number, PromptVersion>();

  for (const versionFile of versionFiles) {
    const versionPath = path.join(versionsDirectoryPath, versionFile);
    const parsed = await readJsonFile(versionPath);
    const validated = validatePromptVersionFile(parsed);

    if (!validated.ok) {
      throw createValidationError(`Prompt version file "${versionPath}" is invalid.`, validated.errors);
    }

    const version = validated.value;

    if (version.slug !== slug) {
      throw new Error(`Prompt version file "${versionPath}" has slug "${version.slug}" but lives under "${slug}".`);
    }

    if (version.id !== `${version.slug}@v${version.version}`) {
      throw new Error(`Prompt version file "${versionPath}" has id "${version.id}" but expected "${version.slug}@v${version.version}".`);
    }

    if (versions.has(version.version)) {
      throw new Error(`Prompt "${slug}" declares version ${version.version} more than once.`);
    }

    versions.set(version.version, version);
  }

  return versions;
}

async function loadPromptRelease(promptDirectoryPath: string, slug: string): Promise<PromptRelease> {
  const releasePath = path.join(promptDirectoryPath, "release.json");
  const parsed = await readJsonFile(releasePath);
  const validated = validatePromptReleaseFile(parsed);

  if (!validated.ok) {
    throw createValidationError(`Prompt release file "${releasePath}" is invalid.`, validated.errors);
  }

  if (validated.value.slug !== slug) {
    throw new Error(`Prompt release file "${releasePath}" has slug "${validated.value.slug}" but lives under "${slug}".`);
  }

  return validated.value;
}

async function loadPrompt(promptRootPath: string, slug: string): Promise<LoadedPrompt> {
  const [release, versions] = await Promise.all([
    loadPromptRelease(promptRootPath, slug),
    loadPromptVersions(promptRootPath, slug)
  ]);

  if (!versions.has(release.published_version)) {
    throw new Error(`Prompt "${slug}" publishes version ${release.published_version}, but that version does not exist on disk.`);
  }

  return {
    slug,
    directoryPath: promptRootPath,
    release,
    versions
  };
}

export async function loadProject(projectRootPath: string): Promise<LoadedProject> {
  const rootPath = path.resolve(projectRootPath);
  const configPath = path.join(rootPath, TEMBRIC_CONFIG_FILENAME);
  const parsedConfig = await readJsonFile(configPath);
  const validatedConfig = validateTembricProjectConfig(parsedConfig);

  if (!validatedConfig.ok) {
    throw createValidationError(`Project config file "${configPath}" is invalid.`, validatedConfig.errors);
  }

  const promptsDirectoryPath = path.join(rootPath, "prompts");
  const promptEntries = await readdir(promptsDirectoryPath, { withFileTypes: true });
  const promptDirectories = promptEntries.filter((entry) => entry.isDirectory());
  const prompts = new Map<string, LoadedPrompt>();

  for (const promptDirectory of promptDirectories) {
    const slug = promptDirectory.name;
    const loadedPrompt = await loadPrompt(path.join(promptsDirectoryPath, slug), slug);
    prompts.set(slug, loadedPrompt);
  }

  return {
    rootPath,
    config: validatedConfig.value,
    prompts
  };
}
