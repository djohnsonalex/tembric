import { constants } from "node:fs";
import { access, mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";

import { TEMBRIC_CONFIG_FILENAME, type TembricProjectConfig } from "./config.js";
import type { PromptVersion } from "./prompt-version.js";
import type { PromptRelease } from "./release.js";
import {
  validatePromptReleaseFile,
  validatePromptVersionFile,
  validateTembricProjectConfig
} from "./validators.js";

export interface SavePromptVersionOptions {
  overwrite?: boolean;
}

function createValidationError(message: string, details: string[]): Error {
  return new Error(`${message} ${details.join("; ")}`.trim());
}

function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function ensureValidProjectConfig(config: TembricProjectConfig): void {
  const validation = validateTembricProjectConfig(config);

  if (!validation.ok) {
    throw createValidationError("Project config is invalid.", validation.errors);
  }
}

function ensureValidPromptVersion(promptVersion: PromptVersion): void {
  const validation = validatePromptVersionFile(promptVersion);

  if (!validation.ok) {
    throw createValidationError("Prompt version is invalid.", validation.errors);
  }

  const expectedId = `${promptVersion.slug}@v${promptVersion.version}`;

  if (promptVersion.id !== expectedId) {
    throw new Error(`Prompt version id "${promptVersion.id}" must match "${expectedId}".`);
  }
}

function ensureValidPromptRelease(release: PromptRelease): void {
  const validation = validatePromptReleaseFile(release);

  if (!validation.ok) {
    throw createValidationError("Prompt release is invalid.", validation.errors);
  }
}

function getPromptDirectoryPath(projectRootPath: string, slug: string): string {
  return path.join(projectRootPath, "prompts", slug);
}

function getPromptVersionsDirectoryPath(projectRootPath: string, slug: string): string {
  return path.join(getPromptDirectoryPath(projectRootPath, slug), "versions");
}

function getPromptVersionFilePath(projectRootPath: string, slug: string, version: number): string {
  return path.join(getPromptVersionsDirectoryPath(projectRootPath, slug), `v${version}.json`);
}

function getPromptReleaseFilePath(projectRootPath: string, slug: string): string {
  return path.join(getPromptDirectoryPath(projectRootPath, slug), "release.json");
}

export async function createProject(
  projectRootPath: string,
  config: TembricProjectConfig
): Promise<string> {
  const rootPath = path.resolve(projectRootPath);
  ensureValidProjectConfig(config);

  await mkdir(path.join(rootPath, "prompts"), { recursive: true });
  await saveProjectConfig(rootPath, config);

  return rootPath;
}

export async function saveProjectConfig(
  projectRootPath: string,
  config: TembricProjectConfig
): Promise<string> {
  const rootPath = path.resolve(projectRootPath);
  ensureValidProjectConfig(config);

  await mkdir(rootPath, { recursive: true });

  const configPath = path.join(rootPath, TEMBRIC_CONFIG_FILENAME);
  await writeFile(configPath, formatJson(config), "utf8");

  return configPath;
}

export async function savePromptVersion(
  projectRootPath: string,
  promptVersion: PromptVersion,
  options: SavePromptVersionOptions = {}
): Promise<string> {
  const rootPath = path.resolve(projectRootPath);
  ensureValidPromptVersion(promptVersion);

  const versionPath = getPromptVersionFilePath(rootPath, promptVersion.slug, promptVersion.version);
  const overwrite = options.overwrite ?? false;

  if (!overwrite && (await pathExists(versionPath))) {
    throw new Error(`Prompt version file already exists at "${versionPath}". Versions are immutable by default.`);
  }

  await mkdir(path.dirname(versionPath), { recursive: true });
  await writeFile(versionPath, formatJson(promptVersion), "utf8");

  return versionPath;
}

export async function savePromptRelease(
  projectRootPath: string,
  release: PromptRelease
): Promise<string> {
  const rootPath = path.resolve(projectRootPath);
  ensureValidPromptRelease(release);

  const releasePath = getPromptReleaseFilePath(rootPath, release.slug);
  await mkdir(path.dirname(releasePath), { recursive: true });
  await writeFile(releasePath, formatJson(release), "utf8");

  return releasePath;
}

export async function publishPromptVersion(
  projectRootPath: string,
  slug: string,
  version: number
): Promise<string> {
  const rootPath = path.resolve(projectRootPath);
  const versionPath = getPromptVersionFilePath(rootPath, slug, version);

  if (!(await pathExists(versionPath))) {
    throw new Error(`Cannot publish prompt "${slug}" version ${version} because "${versionPath}" does not exist.`);
  }

  return savePromptRelease(rootPath, {
    slug,
    published_version: version
  });
}
