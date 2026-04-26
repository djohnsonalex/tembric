import type { PromptRelease } from "./release.js";
import type { PromptDraft } from "./prompt-draft.js";
import type { PromptVersion } from "./prompt-version.js";
import type { RuntimeBundle } from "./runtime-bundle.js";
import type { TembricProjectConfig } from "./config.js";

export const tembricProjectConfigSchema = {
  type: "object",
  properties: {
    project_name: { type: "string", minLength: 1 },
    project_id: { type: "string", minLength: 1 },
    format_version: { type: "integer", const: 1 },
    remote_runtime_url: {
      anyOf: [{ type: "string", minLength: 1 }, { type: "null" }]
    }
  },
  required: ["project_name", "project_id", "format_version"],
  additionalProperties: false
} as const satisfies Record<string, unknown>;

export const promptReleaseSchema = {
  type: "object",
  properties: {
    slug: { type: "string", minLength: 1 },
    published_version: { type: "integer", minimum: 1 },
    labels: {
      type: "object",
      additionalProperties: { type: "integer", minimum: 1 }
    }
  },
  required: ["slug", "published_version"],
  additionalProperties: false
} as const satisfies Record<string, unknown>;

export const promptVersionSchema = {
  type: "object",
  properties: {
    id: { type: "string", minLength: 1 },
    slug: { type: "string", minLength: 1 },
    version: { type: "integer", minimum: 1 },
    name: { type: "string", minLength: 1 },
    system_prompt: { type: "string" },
    user_template: { type: "string" },
    variables_schema: { type: "object" },
    model_config: {
      type: "object",
      properties: {
        target: {
          type: "object",
          properties: {
            kind: { const: "direct" },
            provider: {
              type: "string",
              enum: ["openai", "anthropic", "google", "xai"]
            }
          },
          required: ["kind", "provider"],
          additionalProperties: false
        },
        model: { type: "string", minLength: 1 },
        temperature: { type: "number", minimum: 0, maximum: 2 },
        max_tokens: { type: "integer", minimum: 1 }
      },
      required: ["target", "model"],
      additionalProperties: false
    },
    output_schema: {
      anyOf: [{ type: "object" }, { type: "null" }]
    }
  },
  required: [
    "id",
    "slug",
    "version",
    "name",
    "system_prompt",
    "user_template",
    "variables_schema",
    "model_config",
    "output_schema"
  ],
  additionalProperties: false
} as const satisfies Record<string, unknown>;

export const promptDraftSchema = {
  type: "object",
  properties: {
    slug: { type: "string", minLength: 1 },
    name: { type: "string", minLength: 1 },
    system_prompt: { type: "string" },
    user_template: { type: "string" },
    variables_schema: { type: "object" },
    model_config: promptVersionSchema.properties.model_config,
    output_schema: promptVersionSchema.properties.output_schema
  },
  required: [
    "slug",
    "name",
    "system_prompt",
    "user_template",
    "variables_schema",
    "model_config",
    "output_schema"
  ],
  additionalProperties: false
} as const satisfies Record<string, unknown>;

export const runtimeBundleSchema = {
  type: "object",
  properties: {
    bundle_version: { type: "integer", const: 1 },
    bundle_id: { type: "string", minLength: 1 },
    created_at: { type: "string", minLength: 1 },
    project: {
      type: "object",
      properties: {
        project_name: { type: "string", minLength: 1 },
        project_id: { type: "string", minLength: 1 },
        format_version: { type: "integer", const: 1 }
      },
      required: ["project_name", "project_id", "format_version"],
      additionalProperties: false
    },
    prompts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          slug: { type: "string", minLength: 1 },
          published_version: { type: "integer", minimum: 1 },
          labels: {
            type: "object",
            additionalProperties: { type: "integer", minimum: 1 }
          },
          versions: {
            type: "array",
            minItems: 1,
            items: promptVersionSchema
          }
        },
        required: ["slug", "published_version", "labels", "versions"],
        additionalProperties: false
      }
    }
  },
  required: ["bundle_version", "bundle_id", "created_at", "project", "prompts"],
  additionalProperties: false
} as const satisfies Record<string, unknown>;

export type TembricProjectConfigSchema = TembricProjectConfig;
export type PromptReleaseSchema = PromptRelease;
export type PromptVersionSchema = PromptVersion;
export type PromptDraftSchema = PromptDraft;
export type RuntimeBundleSchema = RuntimeBundle;
