export type SimpleVariableType = "string" | "number" | "integer" | "boolean";

export interface VariableRow {
  name: string;
  type: SimpleVariableType;
  required: boolean;
  description: string;
  sample: string;
}

export interface SimpleVariableSchema {
  rows: VariableRow[];
  additionalProperties?: boolean;
}

export type VariableSchemaWarningKind = "missing" | "unused";

export interface VariableSchemaWarning {
  kind: VariableSchemaWarningKind;
  name: string;
  message: string;
}

const simpleTypes = new Set<SimpleVariableType>(["string", "number", "integer", "boolean"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getRequiredNames(schema: Record<string, unknown>): Set<string> {
  return new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((item): item is string => typeof item === "string")
      : []
  );
}

function sampleToText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return "";
}

function textToSample(value: string, type: SimpleVariableType): unknown {
  if (!value.trim()) {
    return undefined;
  }

  if (type === "boolean") {
    return value === "true";
  }

  if (type === "number" || type === "integer") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return value;
}

export function parseJsonObject(label: string, value: string): Record<string, unknown> {
  const parsed = JSON.parse(value) as unknown;

  if (!isRecord(parsed)) {
    throw new Error(`${label} must be a JSON object.`);
  }

  return parsed;
}

export function getSchemaPropertyNames(schema: Record<string, unknown>): string[] {
  const properties = schema.properties;

  if (!isRecord(properties)) {
    return [];
  }

  return Object.keys(properties);
}

export function getSchemaPropertyType(
  schema: Record<string, unknown>,
  propertyName: string
): SimpleVariableType {
  const properties = schema.properties;

  if (!isRecord(properties)) {
    return "string";
  }

  const property = properties[propertyName];

  if (!isRecord(property) || typeof property.type !== "string") {
    return "string";
  }

  return simpleTypes.has(property.type as SimpleVariableType)
    ? property.type as SimpleVariableType
    : "string";
}

export function createVariablesFromSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const properties = schema.properties;

  if (!isRecord(properties)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(properties).map(([name, property]) => {
      const type = getSchemaPropertyType(schema, name);

      if (isRecord(property) && Array.isArray(property.examples) && property.examples.length > 0) {
        const sample = property.examples[0];

        if (
          typeof sample === "string"
          || typeof sample === "number"
          || typeof sample === "boolean"
        ) {
          return [name, sample];
        }
      }

      if (type === "number" || type === "integer") {
        return [name, 0];
      }

      if (type === "boolean") {
        return [name, false];
      }

      return [name, ""];
    })
  );
}

export function schemaToSimpleVariables(schema: Record<string, unknown>): SimpleVariableSchema | null {
  if (schema.type !== "object") {
    return null;
  }

  const allowedTopLevelKeys = new Set(["type", "properties", "required", "additionalProperties"]);

  if (Object.keys(schema).some((key) => !allowedTopLevelKeys.has(key))) {
    return null;
  }

  if (
    "additionalProperties" in schema
    && typeof schema.additionalProperties !== "boolean"
  ) {
    return null;
  }

  const properties = schema.properties;

  if (!isRecord(properties)) {
    return null;
  }

  const required = getRequiredNames(schema);
  const rows: VariableRow[] = [];

  for (const [name, property] of Object.entries(properties)) {
    if (!isRecord(property)) {
      return null;
    }

    const allowedPropertyKeys = new Set(["type", "description", "examples"]);

    if (Object.keys(property).some((key) => !allowedPropertyKeys.has(key))) {
      return null;
    }

    if (typeof property.type !== "string" || !simpleTypes.has(property.type as SimpleVariableType)) {
      return null;
    }

    if ("description" in property && typeof property.description !== "string") {
      return null;
    }

    if (
      "examples" in property
      && (
        !Array.isArray(property.examples)
        || property.examples.some((item) => !["string", "number", "boolean"].includes(typeof item))
      )
    ) {
      return null;
    }

    rows.push({
      name,
      type: property.type as SimpleVariableType,
      required: required.has(name),
      description: typeof property.description === "string" ? property.description : "",
      sample: Array.isArray(property.examples) ? sampleToText(property.examples[0]) : ""
    });
  }

  return {
    rows,
    ...("additionalProperties" in schema
      ? { additionalProperties: schema.additionalProperties as boolean }
      : {})
  };
}

export function simpleVariablesToSchema(input: SimpleVariableSchema): Record<string, unknown> {
  const properties = Object.fromEntries(
    input.rows.map((row) => {
      const property: Record<string, unknown> = {
        type: row.type
      };
      const description = row.description.trim();
      const sample = textToSample(row.sample, row.type);

      if (description) {
        property.description = description;
      }

      if (typeof sample !== "undefined") {
        property.examples = [sample];
      }

      return [row.name.trim(), property];
    })
  );
  const required = input.rows
    .filter((row) => row.required)
    .map((row) => row.name.trim())
    .filter(Boolean);

  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
    ...(typeof input.additionalProperties === "boolean"
      ? { additionalProperties: input.additionalProperties }
      : {})
  };
}

export function findTemplateVariables(systemPrompt: string, userTemplate: string): string[] {
  const variables = new Set<string>();
  const pattern = /{{\s*([A-Za-z_][A-Za-z0-9_]*)\s*}}/g;
  const combined = `${systemPrompt}\n${userTemplate}`;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(combined)) !== null) {
    const variableName = match[1];

    if (variableName) {
      variables.add(variableName);
    }
  }

  return [...variables].sort((left, right) => left.localeCompare(right));
}

export function findVariableSchemaWarnings(input: {
  schema: Record<string, unknown>;
  templateVariables: string[];
}): VariableSchemaWarning[] {
  const schemaVariables = new Set(getSchemaPropertyNames(input.schema));
  const templateVariables = new Set(input.templateVariables);
  const warnings: VariableSchemaWarning[] = [];

  for (const variable of input.templateVariables) {
    if (!schemaVariables.has(variable)) {
      warnings.push({
        kind: "missing",
        name: variable,
        message: `Template uses {{${variable}}}, but it is not defined.`
      });
    }
  }

  for (const variable of [...schemaVariables].sort((left, right) => left.localeCompare(right))) {
    if (!templateVariables.has(variable)) {
      warnings.push({
        kind: "unused",
        name: variable,
        message: `${variable} is defined but not used in the prompt template.`
      });
    }
  }

  return warnings;
}

export function addVariableToSchema(
  schema: Record<string, unknown>,
  name: string
): Record<string, unknown> {
  const simpleSchema = schemaToSimpleVariables(schema);

  if (!simpleSchema) {
    return schema;
  }

  if (simpleSchema.rows.some((row) => row.name === name)) {
    return schema;
  }

  return simpleVariablesToSchema({
    ...simpleSchema,
    rows: [
      ...simpleSchema.rows,
      {
        name,
        type: "string",
        required: true,
        description: "",
        sample: ""
      }
    ]
  });
}

export function removeVariableFromSchema(
  schema: Record<string, unknown>,
  name: string
): Record<string, unknown> {
  const simpleSchema = schemaToSimpleVariables(schema);

  if (!simpleSchema) {
    return schema;
  }

  return simpleVariablesToSchema({
    ...simpleSchema,
    rows: simpleSchema.rows.filter((row) => row.name !== name)
  });
}
