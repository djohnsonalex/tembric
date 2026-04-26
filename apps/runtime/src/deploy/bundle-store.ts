import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import * as path from "node:path";

import { validateRuntimeBundle, type RuntimeBundle } from "@tembric/project-spec";

function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function createValidationError(bundlePath: string, errors: string[]): Error {
  return new Error(`Runtime bundle at "${bundlePath}" is invalid. ${errors.join("; ")}`);
}

function parseBundleJson(bundlePath: string, raw: string): RuntimeBundle {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown JSON parse error.";
    throw new Error(`Failed to parse runtime bundle at "${bundlePath}": ${message}`);
  }

  const validation = validateRuntimeBundle(parsed);

  if (!validation.ok) {
    throw createValidationError(bundlePath, validation.errors);
  }

  return validation.value;
}

export function resolveDefaultRuntimeDataDir(): string {
  return process.env.TEMBRIC_RUNTIME_DATA_DIR
    ? path.resolve(process.env.TEMBRIC_RUNTIME_DATA_DIR)
    : path.resolve(process.cwd(), "runtime-data");
}

export function resolveDefaultRuntimeBundlePath(): string {
  return process.env.TEMBRIC_BUNDLE_PATH
    ? path.resolve(process.env.TEMBRIC_BUNDLE_PATH)
    : path.join(resolveDefaultRuntimeDataDir(), "bundle.json");
}

export function loadRuntimeBundleFromDiskIfExistsSync(bundlePath: string): RuntimeBundle | undefined {
  if (!existsSync(bundlePath)) {
    return undefined;
  }

  return parseBundleJson(bundlePath, readFileSync(bundlePath, "utf8"));
}

export async function loadRuntimeBundleFromDiskIfExists(bundlePath: string): Promise<RuntimeBundle | undefined> {
  if (!existsSync(bundlePath)) {
    return undefined;
  }

  return parseBundleJson(bundlePath, await readFile(bundlePath, "utf8"));
}

export async function persistRuntimeBundleAtomically(bundlePath: string, bundle: RuntimeBundle): Promise<void> {
  const bundleDirectory = path.dirname(bundlePath);
  const temporaryPath = path.join(
    bundleDirectory,
    `.bundle-${process.pid}-${Date.now()}.tmp`
  );

  await mkdir(bundleDirectory, { recursive: true });
  await writeFile(temporaryPath, formatJson(bundle), "utf8");
  await rename(temporaryPath, bundlePath);
}
