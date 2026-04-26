import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";
import { createHash } from "node:crypto";

import type { PromptRelease } from "./release.js";
import type { PromptDraft } from "./prompt-draft.js";
import type { PromptVersion } from "./prompt-version.js";
import type { RuntimeBundle } from "./runtime-bundle.js";
import type { TembricProjectConfig } from "./config.js";
import {
  promptDraftSchema,
  promptReleaseSchema,
  promptVersionSchema,
  runtimeBundleSchema,
  tembricProjectConfigSchema
} from "./schemas.js";

const ajv = new Ajv({
  allErrors: true,
  strict: false
});

const validateProjectConfig = ajv.compile<TembricProjectConfig>(tembricProjectConfigSchema);
const validatePromptRelease = ajv.compile<PromptRelease>(promptReleaseSchema);
const validatePromptVersion = ajv.compile<PromptVersion>(promptVersionSchema);
const validatePromptDraftFile = ajv.compile<PromptDraft>(promptDraftSchema);
const validateRuntimeBundleSchemaFile = ajv.compile<RuntimeBundle>(runtimeBundleSchema);

type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface ValidationSuccess<T> {
  ok: true;
  value: T;
}

export interface ValidationFailure {
  ok: false;
  errors: string[];
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

export function formatAjvErrors(errors: ErrorObject[] | null | undefined): string[] {
  if (!errors || errors.length === 0) {
    return ["Unknown validation error."];
  }

  return errors.map((error) => {
    const path = error.instancePath || "/";
    return `${path} ${error.message ?? "is invalid"}`.trim();
  });
}

function validateWithSchema<T>(
  validator: ValidateFunction<T>,
  value: unknown
): ValidationResult<T> {
  if (validator(value)) {
    return {
      ok: true,
      value
    };
  }

  return {
    ok: false,
    errors: formatAjvErrors(validator.errors)
  };
}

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

function calculateRuntimeBundleId(bundle: RuntimeBundle): string {
  return createHash("sha256")
    .update(stableStringify({
      bundle_version: bundle.bundle_version,
      project: bundle.project,
      prompts: bundle.prompts
    }))
    .digest("hex");
}

export function validateTembricProjectConfig(value: unknown): ValidationResult<TembricProjectConfig> {
  return validateWithSchema(validateProjectConfig, value);
}

export function validatePromptReleaseFile(value: unknown): ValidationResult<PromptRelease> {
  return validateWithSchema(validatePromptRelease, value);
}

export function validatePromptVersionFile(value: unknown): ValidationResult<PromptVersion> {
  return validateWithSchema(validatePromptVersion, value);
}

export function validatePromptDraft(value: unknown): ValidationResult<PromptDraft> {
  return validateWithSchema(validatePromptDraftFile, value);
}

function collectRuntimeBundleErrors(bundle: RuntimeBundle): string[] {
  const errors: string[] = [];
  const promptSlugs = new Set<string>();
  const expectedBundleId = calculateRuntimeBundleId(bundle);

  if (bundle.bundle_id !== expectedBundleId) {
    errors.push(`Bundle id "${bundle.bundle_id}" does not match the bundle content hash.`);
  }

  for (const prompt of bundle.prompts) {
    if (promptSlugs.has(prompt.slug)) {
      errors.push(`Prompt "${prompt.slug}" appears more than once in the bundle.`);
      continue;
    }

    promptSlugs.add(prompt.slug);

    const versionNumbers = new Set<number>();

    for (const version of prompt.versions) {
      if (version.slug !== prompt.slug) {
        errors.push(`Prompt "${prompt.slug}" contains version "${version.id}" with slug "${version.slug}".`);
      }

      if (version.id !== `${version.slug}@v${version.version}`) {
        errors.push(`Prompt version "${version.id}" must match "${version.slug}@v${version.version}".`);
      }

      if (versionNumbers.has(version.version)) {
        errors.push(`Prompt "${prompt.slug}" declares version ${version.version} more than once.`);
      }

      versionNumbers.add(version.version);
    }

    if (!versionNumbers.has(prompt.published_version)) {
      errors.push(`Prompt "${prompt.slug}" publishes version ${prompt.published_version}, but that version is not bundled.`);
    }

    const productionVersion = prompt.labels.production;

    if (typeof productionVersion !== "number") {
      errors.push(`Prompt "${prompt.slug}" must include a production release label.`);
    } else if (productionVersion !== prompt.published_version) {
      errors.push(`Prompt "${prompt.slug}" has production label v${productionVersion}, but published_version is v${prompt.published_version}.`);
    }

    for (const [label, version] of Object.entries(prompt.labels)) {
      if (!versionNumbers.has(version)) {
        errors.push(`Prompt "${prompt.slug}" label "${label}" points to missing version ${version}.`);
      }
    }
  }

  return errors;
}

export function validateRuntimeBundle(value: unknown): ValidationResult<RuntimeBundle> {
  const schemaValidation = validateWithSchema(validateRuntimeBundleSchemaFile, value);

  if (!schemaValidation.ok) {
    return schemaValidation;
  }

  const semanticErrors = collectRuntimeBundleErrors(schemaValidation.value);

  if (semanticErrors.length > 0) {
    return {
      ok: false,
      errors: semanticErrors
    };
  }

  return schemaValidation;
}

export function validateDataAgainstSchema<T = unknown>(
  schema: Record<string, unknown>,
  value: unknown
): ValidationResult<T> {
  const validator = ajv.compile<T>(schema);
  return validateWithSchema(validator, value);
}
