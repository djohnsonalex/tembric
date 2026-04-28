import type {
  CapabilityIssue,
  ExecutionIntent,
  ExecutionPlan,
  ModelCapabilities,
  PromptResponseFormat,
  ReasoningEffort,
  ResolveExecutionPlanInput,
  ResolveExecutionPlanResult,
  StructuredOutputMode,
  SupportLevel
} from "./types.js";

type SupportedProviderName = "openai" | "anthropic" | "google" | "xai";

interface CapabilityMatchRule {
  exact?: string;
  prefix?: string;
}

interface CapabilityProfile {
  provider: SupportedProviderName;
  match: CapabilityMatchRule;
  systemInstruction: SupportLevel;
  temperature: SupportLevel;
  maxOutputTokens: SupportLevel;
  structuredOutput: StructuredOutputMode;
  defaultReasoningEffort?: ReasoningEffort;
  transformStructuredOutputSchema?: (schema: Record<string, unknown>) => Record<string, unknown>;
}

const capabilityProfiles: CapabilityProfile[] = [
  {
    provider: "openai",
    match: { prefix: "gpt-4.1" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema"
  },
  {
    provider: "openai",
    match: { prefix: "gpt-5" },
    systemInstruction: "native",
    temperature: "unsupported",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    defaultReasoningEffort: "low"
  },
  {
    provider: "anthropic",
    match: { prefix: "claude-opus-4" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformAnthropicStructuredOutputSchema
  },
  {
    provider: "anthropic",
    match: { prefix: "claude-sonnet-4" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformAnthropicStructuredOutputSchema
  },
  {
    provider: "anthropic",
    match: { prefix: "claude-haiku-4.5" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformAnthropicStructuredOutputSchema
  },
  {
    provider: "anthropic",
    match: { prefix: "claude-3.5" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "none"
  },
  {
    provider: "anthropic",
    match: { prefix: "claude-3" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "none"
  },
  {
    provider: "google",
    match: { prefix: "gemini-2.0" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformGeminiStructuredOutputSchema
  },
  {
    provider: "google",
    match: { prefix: "gemini-2.5" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformGeminiStructuredOutputSchema
  },
  {
    provider: "google",
    match: { prefix: "gemini-3" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformGeminiStructuredOutputSchema
  },
  {
    provider: "xai",
    match: { prefix: "grok-" },
    systemInstruction: "native",
    temperature: "native",
    maxOutputTokens: "native",
    structuredOutput: "native_json_schema",
    transformStructuredOutputSchema: transformXaiStructuredOutputSchema
  }
];

function normalizeProvider(provider: string): string {
  return provider.trim().toLowerCase();
}

function normalizeModel(model: string): string {
  return model.trim().toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function transformSchemaNode(
  value: unknown,
  onObject: (objectNode: Record<string, unknown>) => void
): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => transformSchemaNode(entry, onObject));
  }

  if (!isRecord(value)) {
    return value;
  }

  const transformedEntries = Object.entries(value).map(([key, entryValue]) => [
    key,
    transformSchemaNode(entryValue, onObject)
  ]);
  const transformed = Object.fromEntries(transformedEntries);

  onObject(transformed);

  return transformed;
}

function cloneSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return structuredClone(schema);
}

function stripObjectKeys(schema: Record<string, unknown>, keys: string[]): void {
  for (const key of keys) {
    delete schema[key];
  }
}

function transformAnthropicStructuredOutputSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return transformSchemaNode(cloneSchema(schema), (objectNode) => {
    stripObjectKeys(objectNode, [
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems"
    ]);
  }) as Record<string, unknown>;
}

function transformGeminiStructuredOutputSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return transformSchemaNode(cloneSchema(schema), (objectNode) => {
    if (!isRecord(objectNode.properties)) {
      return;
    }

    objectNode.propertyOrdering = Object.keys(objectNode.properties);
  }) as Record<string, unknown>;
}

function transformXaiStructuredOutputSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return transformSchemaNode(cloneSchema(schema), (objectNode) => {
    stripObjectKeys(objectNode, ["minLength", "maxLength", "minItems", "maxItems", "maxItem"]);
  }) as Record<string, unknown>;
}

function createIssue(
  code: CapabilityIssue["code"],
  message: string,
  intent: ExecutionIntent
): CapabilityIssue {
  return {
    code,
    message,
    severity: intent === "published" ? "error" : "warning"
  };
}

function createIssueWithSeverity(
  code: CapabilityIssue["code"],
  message: string,
  severity: CapabilityIssue["severity"]
): CapabilityIssue {
  return {
    code,
    message,
    severity
  };
}

function findCapabilityProfile(provider: string, model: string): CapabilityProfile | undefined {
  const normalizedProvider = normalizeProvider(provider);
  const normalizedModel = normalizeModel(model);

  const exactMatch = capabilityProfiles.find(
    (profile) => profile.provider === normalizedProvider && profile.match.exact === normalizedModel
  );

  if (exactMatch) {
    return exactMatch;
  }

  const prefixMatches = capabilityProfiles
    .filter((profile) => profile.provider === normalizedProvider && profile.match.prefix)
    .sort((left, right) => (right.match.prefix?.length ?? 0) - (left.match.prefix?.length ?? 0));

  return prefixMatches.find((profile) => normalizedModel.startsWith(profile.match.prefix ?? ""));
}

function bestEffortJsonSystemPrompt(
  systemPrompt: string,
  schema: Record<string, unknown>
): string {
  const instruction = `Return valid JSON only. The JSON must match this schema: ${JSON.stringify(schema)}`;

  if (systemPrompt.includes(instruction)) {
    return systemPrompt;
  }

  return systemPrompt ? `${systemPrompt}\n\n${instruction}` : instruction;
}

function getStructuredResponseFormat(
  input: ResolveExecutionPlanInput,
  capabilities: ModelCapabilities,
  transformStructuredOutputSchema: CapabilityProfile["transformStructuredOutputSchema"],
  issues: CapabilityIssue[]
): {
  responseFormat: PromptResponseFormat;
  outputMode: StructuredOutputMode;
  systemPrompt: string;
} {
  if (!input.outputSchema) {
    return {
      responseFormat: { type: "text" },
      outputMode: "none",
      systemPrompt: input.systemPrompt
    };
  }

  if (!capabilities.known) {
    if (input.intent === "published") {
      return {
        responseFormat: { type: "text" },
        outputMode: "none",
        systemPrompt: input.systemPrompt
      };
    }

    return {
      responseFormat: {
        type: "best_effort_json",
        schema: cloneSchema(input.outputSchema)
      },
      outputMode: "best_effort_json",
      systemPrompt: bestEffortJsonSystemPrompt(input.systemPrompt, input.outputSchema)
    };
  }

  if (capabilities.structuredOutput === "native_json_schema") {
    return {
      responseFormat: {
        type: "json_schema",
        schema: transformStructuredOutputSchema
          ? transformStructuredOutputSchema(input.outputSchema)
          : cloneSchema(input.outputSchema)
      },
      outputMode: "native_json_schema",
      systemPrompt: input.systemPrompt
    };
  }

  issues.push(
    createIssue(
      "STRUCTURED_OUTPUT_NOT_SUPPORTED",
      `Provider "${input.provider}" model "${input.model}" does not support native structured output required for published prompts.`,
      input.intent
    )
  );

  if (input.intent === "published") {
    return {
      responseFormat: { type: "text" },
      outputMode: "none",
      systemPrompt: input.systemPrompt
    };
  }

  return {
    responseFormat: {
      type: "best_effort_json",
      schema: cloneSchema(input.outputSchema)
    },
    outputMode: "best_effort_json",
    systemPrompt: bestEffortJsonSystemPrompt(input.systemPrompt, input.outputSchema)
  };
}

export function getModelCapabilities(provider: string, model: string): ModelCapabilities {
  const profile = findCapabilityProfile(provider, model);

  if (!profile) {
    return {
      provider,
      model,
      known: false,
      systemInstruction: "unknown",
      temperature: "unknown",
      maxOutputTokens: "unknown",
      structuredOutput: "none"
    };
  }

  return {
    provider,
    model,
    known: true,
    systemInstruction: profile.systemInstruction,
    temperature: profile.temperature,
    maxOutputTokens: profile.maxOutputTokens,
    structuredOutput: profile.structuredOutput
  };
}

export function resolveExecutionPlan(input: ResolveExecutionPlanInput): ResolveExecutionPlanResult {
  const issues: CapabilityIssue[] = [];
  const capabilityProfile = findCapabilityProfile(input.provider, input.model);
  const capabilities = getModelCapabilities(input.provider, input.model);

  if (!capabilities.known) {
    issues.push(
      createIssueWithSeverity(
        "UNKNOWN_MODEL",
        `Provider "${input.provider}" model "${input.model}" is not in Tembric's capability registry.`,
        input.intent === "published" && input.outputSchema ? "error" : "warning"
      )
    );
  }

  let normalizedTemperature: number | undefined;
  let normalizedMaxTokens: number | undefined;

  if (typeof input.temperature === "number") {
    if (capabilities.temperature === "unsupported") {
      issues.push(
        createIssue(
          "UNSUPPORTED_MODEL_PARAMETER",
          `Provider "${input.provider}" model "${input.model}" does not support "temperature".`,
          input.intent
        )
      );
    } else {
      normalizedTemperature = input.temperature;
    }
  }

  if (typeof input.maxTokens === "number") {
    if (capabilities.maxOutputTokens === "unsupported") {
      issues.push(
        createIssue(
          "UNSUPPORTED_MODEL_PARAMETER",
          `Provider "${input.provider}" model "${input.model}" does not support "max_tokens".`,
          input.intent
        )
      );
    } else {
      normalizedMaxTokens = input.maxTokens;
    }
  }

  const {
    responseFormat,
    outputMode,
    systemPrompt
  } = getStructuredResponseFormat(input, capabilities, capabilityProfile?.transformStructuredOutputSchema, issues);

  if (issues.some((issue) => issue.severity === "error")) {
    return {
      ok: false,
      issues
    };
  }

  const request: ExecutionPlan["request"] = {
    promptSlug: input.promptSlug,
    systemPrompt,
    userPrompt: input.userPrompt,
    model: input.model,
    responseFormat
  };

  if (typeof normalizedTemperature === "number") {
    request.temperature = normalizedTemperature;
  }

  if (typeof normalizedMaxTokens === "number") {
    request.maxTokens = normalizedMaxTokens;
  }

  if (capabilityProfile?.defaultReasoningEffort) {
    request.reasoningEffort = capabilityProfile.defaultReasoningEffort;
  }

  return {
    ok: true,
    plan: {
      provider: input.provider,
      model: input.model,
      capabilities,
      request,
      outputMode,
      issues
    },
    issues
  };
}
