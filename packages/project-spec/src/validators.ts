import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";

import type { PromptRelease } from "./release.js";
import type { PromptVersion } from "./prompt-version.js";
import type { TembricProjectConfig } from "./config.js";
import { promptReleaseSchema, promptVersionSchema, tembricProjectConfigSchema } from "./schemas.js";

const ajv = new Ajv({
  allErrors: true,
  strict: false
});

const validateProjectConfig = ajv.compile<TembricProjectConfig>(tembricProjectConfigSchema);
const validatePromptRelease = ajv.compile<PromptRelease>(promptReleaseSchema);
const validatePromptVersion = ajv.compile<PromptVersion>(promptVersionSchema);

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

export function validateTembricProjectConfig(value: unknown): ValidationResult<TembricProjectConfig> {
  return validateWithSchema(validateProjectConfig, value);
}

export function validatePromptReleaseFile(value: unknown): ValidationResult<PromptRelease> {
  return validateWithSchema(validatePromptRelease, value);
}

export function validatePromptVersionFile(value: unknown): ValidationResult<PromptVersion> {
  return validateWithSchema(validatePromptVersion, value);
}

export function validateDataAgainstSchema<T = unknown>(
  schema: Record<string, unknown>,
  value: unknown
): ValidationResult<T> {
  const validator = ajv.compile<T>(schema);
  return validateWithSchema(validator, value);
}
